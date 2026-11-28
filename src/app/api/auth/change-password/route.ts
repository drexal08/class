import { NextResponse } from "next/server";
import { z } from "zod";
import type { Auth } from "firebase-admin/auth";

import { createFirebaseSession, getCurrentUser } from "@/lib/auth/session";
import { getAdminAuth } from "@/lib/firebase/admin";
import { prisma } from "@/lib/prisma";

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, "Current password is required"),
  newPassword: z.string().min(8, "New password must be at least 8 characters"),
});

/**
 * Verifies the current password against Firebase Identity Toolkit.
 *
 * A successful sign-in both proves the password and yields a fresh id token,
 * so the session can be renewed without asking the user to sign in again.
 */
async function verifyCurrentPassword(
  apiKey: string,
  email: string,
  currentPassword: string,
): Promise<{ idToken: string } | { error: string }> {
  const response = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${apiKey}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email,
        password: currentPassword,
        returnSecureToken: true,
      }),
    },
  );

  const data = (await response.json().catch(() => null)) as {
    idToken?: string;
  } | null;

  if (!response.ok || !data?.idToken) {
    return { error: "Current password is incorrect" };
  }
  return { idToken: data.idToken };
}

/**
 * Every Firebase UID linked to this account.
 *
 * A student who signs in with a student code and then sets their own
 * password keeps the same credentials, so all linked UIDs are updated.
 */
async function linkedFirebaseUids(
  admin: Auth,
  userId: string,
  email: string,
): Promise<string[]> {
  const identities = (await prisma.authIdentity.findMany({
    where: { userId, provider: "firebase" },
    select: { providerUid: true },
  })) as Array<{ providerUid: string }>;

  const uids = new Set(identities.map((identity) => identity.providerUid));

  // The account may predate AuthIdentity rows, so the email lookup is the
  // fallback source of the UID.
  try {
    const firebaseUser = await admin.getUserByEmail(email);
    uids.add(firebaseUser.uid);
  } catch {
    // No Firebase account for this email: the identities above may still cover it.
  }

  return [...uids];
}

/** Writes the new password to every linked Firebase account. */
async function applyNewPassword(
  admin: Auth,
  firebaseUids: string[],
  newPassword: string,
): Promise<boolean> {
  try {
    await Promise.all(
      firebaseUids.map((uid) => admin.updateUser(uid, { password: newPassword })),
    );
    return true;
  } catch {
    return false;
  }
}

/**
 * Records the change on the LMS side.
 *
 * `passwordOverridden` is what stops a later import from resetting the
 * student's password back to the cohort default.
 */
async function recordPasswordChange(userId: string): Promise<void> {
  await prisma.user.update({
    where: { id: userId },
    data: { passwordOverridden: true },
  });

  await prisma.auditEvent.create({
    data: {
      actorId: userId,
      action: "PASSWORD_CHANGED",
      targetType: "User",
      targetId: userId,
    },
  });
}

/** Signs every other device out. Revocation is keyed by Firebase UID. */
async function revokeOtherSessions(
  admin: Auth,
  firebaseUids: string[],
): Promise<void> {
  await Promise.all(
    firebaseUids.map(async (uid) => {
      try {
        await admin.revokeRefreshTokens(uid);
      } catch {
        // A revoked or missing session is not worth failing the change over.
      }
    }),
  );
}

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const user = await getCurrentUser({ allowUnclaimed: true });
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const admin = await getAdminAuth();
  if (!admin) {
    return NextResponse.json(
      { error: "Firebase Admin not configured" },
      { status: 503 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  const parsed = changePasswordSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid request" }, { status: 400 });
  }

  const { currentPassword, newPassword } = parsed.data;

  const apiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      { error: "Firebase API key not configured" },
      { status: 503 },
    );
  }

  const email = user.email;
  if (!email) {
    return NextResponse.json({ error: "No email on account" }, { status: 400 });
  }

  const verified = await verifyCurrentPassword(apiKey, email, currentPassword);
  if ("error" in verified) {
    return NextResponse.json({ error: verified.error }, { status: 401 });
  }

  // The password lives on the Firebase user record, not on the LMS row.
  const firebaseUids = await linkedFirebaseUids(admin, user.id, email);
  if (firebaseUids.length === 0) {
    return NextResponse.json(
      { error: "No Firebase account is linked to this login" },
      { status: 409 },
    );
  }

  if (!(await applyNewPassword(admin, firebaseUids, newPassword))) {
    return NextResponse.json({ error: "Failed to update password in Firebase" }, { status: 500 });
  }

  await recordPasswordChange(user.id);
  await revokeOtherSessions(admin, firebaseUids);

  // Create new session cookie with the new password
  await createFirebaseSession(verified.idToken);

  return NextResponse.json({ ok: true });
}