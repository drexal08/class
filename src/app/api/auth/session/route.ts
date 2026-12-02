import { NextResponse } from "next/server";

import {
  createDevSession,
  createFirebaseSession,
  destroySession,
} from "@/lib/auth/session";
import {
  isDevAuthEnabled,
  isFirebaseAdminConfigured,
} from "@/lib/env";
import { getAdminAuth } from "@/lib/firebase/admin";
import {
  ensureAuthIdentity,
  resolveCanonicalUser,
  sessionUserSelect,
} from "@/lib/auth/identity";
import { prisma } from "@/lib/prisma";
import { accountRoleDecision } from "@/lib/rules";
import { autoMergePendingGoogleStudent } from "@/lib/sdms/auto-merge";
import { sessionSchema } from "@/lib/validators";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Exchanges a Firebase ID token for a session cookie and syncs the user into
 * PostgreSQL (PRD Module A).
 *
 * When Firebase is not configured and AUTH_DEV_MODE is on, accepts an email
 * instead so the app is usable locally without a Firebase project.
 */
export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  const parsed = sessionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid request" },
      { status: 400 },
    );
  }

  const { idToken, intendedRole, devEmail, devName } = parsed.data;

  try {
    if (idToken && isFirebaseAdminConfigured()) {
      return await signInWithFirebase(idToken, intendedRole);
    }

    if (devEmail && isDevAuthEnabled()) {
      return await signInForDevelopment(devEmail, devName, intendedRole);
    }

    return NextResponse.json(
      {
        error: isFirebaseAdminConfigured()
          ? "An ID token is required"
          : "Authentication is not configured on this server. See SETUP.md.",
      },
      { status: 400 },
    );
  } catch (error) {
    console.error("[auth] Sign-in failed", error);
    return NextResponse.json(
      { error: "Could not sign you in. Please try again." },
      { status: 401 },
    );
  }
}

export async function DELETE() {
  await destroySession();
  return NextResponse.json({ ok: true });
}

export async function signInWithFirebase(
  idToken: string,
  intendedRole?: "TEACHER" | "STUDENT",
  options?: { requiredStudentCode?: string },
) {
  const auth = await getAdminAuth();
  if (!auth) {
    return NextResponse.json(
      { error: "Firebase Admin is not configured" },
      { status: 500 },
    );
  }

  const decoded = await auth.verifyIdToken(idToken, true);

  // Firebase's documented guard: only mint a session cookie from a token issued
  // in the last few minutes, so a leaked long-lived ID token is not enough.
  const authTimeMs = (decoded.auth_time ?? 0) * 1000;
  if (Date.now() - authTimeMs > 5 * 60 * 1000) {
    return NextResponse.json(
      { error: "Please sign in again" },
      { status: 401 },
    );
  }

  const email = decoded.email?.trim().toLowerCase() ?? "";
  const displayName = (decoded.name as string | undefined) ?? null;
  const avatarUrl = (decoded.picture as string | undefined) ?? null;
  const bootstrapSuperuser = shouldBootstrapSuperuser(decoded);
  const existing = await resolveCanonicalUser(decoded.uid);

  // A Firebase account can be deleted and recreated: the address stays, the
  // uid does not. Without this the person lands on a brand-new account with
  // none of their school, classes or history, which reads as "my access was
  // taken away". The address identifies the account here.
  let adopted =
    existing ??
    (await adoptAccountByEmail(
      decoded.uid,
      email,
      decoded.email_verified === true ||
        decoded.firebase?.sign_in_provider === "password",
    ));

  if (options?.requiredStudentCode) {
    if (
      !adopted ||
      adopted.role !== "STUDENT" ||
      adopted.studentCode !== options.requiredStudentCode
    ) {
      return NextResponse.json(
        { error: "Code or password is incorrect." },
        { status: 401 },
      );
    }
  }

  if (
    !options?.requiredStudentCode &&
    adopted?.role === "STUDENT" &&
    decoded.email_verified === true &&
    decoded.firebase?.sign_in_provider === "google.com"
  ) {
    const rosterAccount = await autoMergePendingGoogleStudent(adopted.id);
    if (rosterAccount) adopted = rosterAccount;
  }

  const decision = accountRoleDecision({
    existingRole: adopted?.role ?? null,
    intendedRole,
  });

  // Imported code accounts must never be offered a self-selected role.
  if (decision.kind === "ask") {
    if (options?.requiredStudentCode) {
      return NextResponse.json(
        { error: "Code or password is incorrect." },
        { status: 401 },
      );
    }
    return askForRole(email || null, displayName);
  }

  if (decision.kind === "create") {
    const created = await prisma.user.create({
      data: {
        id: decoded.uid,
        email,
        displayName,
        avatarUrl,
        role: decision.role,
        authKind: decoded.firebase?.sign_in_provider === "google.com" ? "GOOGLE" : "EMAIL",
        platformRole: bootstrapSuperuser ? "SUPERUSER" : "USER",
        lastSignInAt: new Date(),
      },
      select: { id: true, role: true, platformRole: true },
    });
    await ensureAuthIdentity({ userId: created.id, providerUid: decoded.uid, email });
    await createFirebaseSession(idToken);
    return NextResponse.json({ ok: true, role: created.role, platformRole: created.platformRole });
  }

  const isPrimaryIdentity = adopted!.id === decoded.uid;
  const updated = await prisma.user.update({
    where: { id: adopted!.id },
    data: {
      // A secondary UID must not flip the canonical account between Google and
      // synthetic addresses. CODE accounts always retain their auth email.
      email: isPrimaryIdentity && adopted!.authKind !== "CODE" && email ? email : undefined,
      displayName: displayName ?? undefined,
      avatarUrl: avatarUrl ?? undefined,
      contactEmail: !isPrimaryIdentity && decoded.email_verified && email ? email : undefined,
      platformRole: bootstrapSuperuser ? "SUPERUSER" : undefined,
      lastSignInAt: new Date(),
    },
    select: { id: true, role: true, platformRole: true },
  });
  await prisma.cohortMember.updateMany({
    where: { userId: updated.id, status: "ACTIVE" },
    data: { lastSignInAt: new Date() },
  });

  await createFirebaseSession(idToken);
  return NextResponse.json({ ok: true, role: updated.role, platformRole: updated.platformRole });
}

/**
 * Links a new Firebase uid to the account that already holds the address.
 *
 * The uid is not the account: it is one way into it. A Firebase account that
 * was deleted and recreated comes back with a new uid and the same address,
 * and the person must land on the same LMS account as before — with the same
 * school membership, classes and marks — not on an empty new one.
 *
 * Only a proven address is adopted: a Google account with a verified
 * address, or a password sign-in, which proves the address by knowing the
 * password. The uid is written to the identity table so every later request
 * resolves to the same account.
 */
async function adoptAccountByEmail(
  providerUid: string,
  email: string,
  addressProven: boolean,
) {
  if (!email || !addressProven) return null;
  // The identity row is what makes the link stick, and it cannot be written
  // without knowing which Firebase project it belongs to.
  if (!process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID?.trim()) return null;

  const byEmail = await prisma.user.findUnique({
    where: { email },
    select: sessionUserSelect,
  });
  if (!byEmail || byEmail.archivedAt) return null;

  await ensureAuthIdentity({ userId: byEmail.id, providerUid, email });
  return byEmail;
}

function shouldBootstrapSuperuser(decoded: {
  email?: string;
  email_verified?: boolean;
}): boolean {
  if (!decoded.email_verified || !decoded.email) return false;
  const allowed = new Set(
    (process.env.SUPERUSER_EMAILS ?? "")
      .split(",")
      .map((email) => email.trim().toLowerCase())
      .filter(Boolean),
  );
  return allowed.has(decoded.email.toLowerCase());
}

async function signInForDevelopment(
  email: string,
  displayName?: string,
  intendedRole?: "TEACHER" | "STUDENT",
) {
  // A stable synthetic uid so repeated dev sign-ins map to the same row.
  const id = `dev_${Buffer.from(email).toString("hex").slice(0, 40)}`;

  const existing = await prisma.user.findUnique({
    where: { email },
    select: { id: true, role: true },
  });

  const decision = accountRoleDecision({
    existingRole: existing?.role ?? null,
    intendedRole,
  });

  if (decision.kind === "ask") {
    return askForRole(email, displayName ?? null);
  }

  if (decision.kind === "create") {
    const created = await prisma.user.create({
      data: {
        id,
        email,
        displayName: displayName ?? email.split("@")[0],
        avatarUrl: null,
        role: decision.role,
      },
      select: { id: true, role: true },
    });

    await createDevSession(created.id);
    return NextResponse.json({ ok: true, role: created.role, dev: true });
  }

  const updated = await prisma.user.update({
    where: { id: existing!.id },
    data: { displayName: displayName ?? undefined },
    select: { id: true, role: true },
  });

  await createDevSession(updated.id);
  return NextResponse.json({ ok: true, role: updated.role, dev: true });
}

/**
 * Tells the browser that the account is new and needs to be told what it is.
 *
 * No user row is created and no session is minted: the account only comes into
 * existence once the person answers, so there is never a half-created student
 * to fix up by hand.
 */
function askForRole(email: string | null, displayName: string | null) {
  return NextResponse.json(
    { needsRole: true, email, displayName },
    { status: 409 },
  );
}
