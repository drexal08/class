import { NextResponse } from "next/server";
import { z } from "zod";

import { clientIp, hashIp } from "@/lib/auth/request-hash";
import { getAdminAuth } from "@/lib/firebase/admin";
import { prisma } from "@/lib/prisma";
import { studentAuthEmail } from "@/lib/sdms/import-normalization";

const loginSchema = z.object({
  code: z.string().min(6).max(20),
  password: z.string().min(1),
});

type PasswordCheck =
  | { ok: true; idToken: string }
  | { ok: false; status: number; error: string };

async function checkRateLimit(codeHash: string, ipHash: string): Promise<{ allowed: boolean; retryAfter?: number }> {
  const now = new Date();
  const windowStart = new Date(now.getTime() - 15 * 60 * 1000);

  // Count failed attempts in the last 15 minutes
  const codeFailures = prisma.loginAttempt.count({
    where: { codeHash, success: false, createdAt: { gte: windowStart } },
  });
  const ipFailures = prisma.loginAttempt.count({
    where: { ipHash, success: false, createdAt: { gte: windowStart } },
  });

  const [codeCount, ipCount] = await Promise.all([codeFailures, ipFailures]);

  // 5 failures/15 min per code, 20/15 min per IP with exponential lockout
  const maxCodeFailures = 5;
  const maxIpFailures = 20;

  if (codeCount >= maxCodeFailures) {
    // Exponential backoff: 15min * 2^(failures - maxCodeFailures)
    const lockoutMinutes = 15 * Math.pow(2, codeCount - maxCodeFailures + 1);
    return { allowed: false, retryAfter: lockoutMinutes * 60 };
  }
  if (ipCount >= maxIpFailures) {
    const lockoutMinutes = 15 * Math.pow(2, ipCount - maxIpFailures + 1);
    return { allowed: false, retryAfter: lockoutMinutes * 60 };
  }

  return { allowed: true };
}

/**
 * Checks the password against Firebase.
 *
 * The browser cannot do this on its own: the server has to see the failure to
 * count it against the rate limit. Every failure returns the same message, so
 * a wrong password and an unknown number look identical from outside.
 */
async function checkPassword(email: string, password: string): Promise<PasswordCheck> {
  const apiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY;
  if (!apiKey) {
    return { ok: false, status: 503, error: "Firebase API key not configured" };
  }

  const response = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${apiKey}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password, returnSecureToken: true }),
    },
  );

  const data = await response.json();
  if (!response.ok || !data.idToken) {
    return { ok: false, status: 401, error: "Code or password is incorrect." };
  }
  return { ok: true, idToken: data.idToken };
}

async function recordAttempt(codeHash: string, ipHash: string, success: boolean): Promise<void> {
  await prisma.loginAttempt
    .create({ data: { codeHash, ipHash, success } })
    .catch((error: unknown) => {
      console.error("[student-code-login] could not record the attempt", error);
    });
}

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const admin = await getAdminAuth();
  if (!admin) {
    return NextResponse.json(
      { error: "Authentication is not configured on this server. See SETUP.md." },
      { status: 503 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Enter your code and password" }, { status: 400 });
  }

  const { code, password } = parsed.data;
  const normalizedCode = code.trim().replace(/\s+/g, "").toUpperCase();
  const ipHash = hashIp(clientIp(request));
  const codeHash = hashIp(normalizedCode);

  const rateLimit = await checkRateLimit(codeHash, ipHash);
  if (!rateLimit.allowed) {
    return NextResponse.json(
      { error: "Too many failed attempts. Please try again later." },
      { status: 429, headers: { "Retry-After": String(rateLimit.retryAfter ?? 900) } },
    );
  }

  const domain = process.env.NEXT_PUBLIC_STUDENT_EMAIL_DOMAIN;
  if (!domain) {
    return NextResponse.json(
      { error: "Student email domain is not configured" },
      { status: 503 },
    );
  }

  const email = studentAuthEmail(normalizedCode, domain);

  const dispute = await prisma.claimDispute.findFirst({
    where: { code: normalizedCode, resolvedAt: null },
    select: { id: true },
  });
  if (dispute) {
    return NextResponse.json(
      { error: "This code has a pending dispute. Please contact your teacher." },
      { status: 409 },
    );
  }

  try {
    await admin.getUserByEmail(email);
    const checked = await checkPassword(email, password);
    if (!checked.ok) {
      await recordAttempt(codeHash, ipHash, false);
      return NextResponse.json({ error: checked.error }, { status: checked.status });
    }

    await recordAttempt(codeHash, ipHash, true);

    const { signInWithFirebase } = await import("@/app/api/auth/session/route");
    return signInWithFirebase(checked.idToken, undefined, { requiredStudentCode: normalizedCode });
  } catch (error) {
    console.error("[student-code-login] Error:", error);
    return NextResponse.json(
      { error: "Code or password is incorrect." },
      { status: 401 },
    );
  }
}
