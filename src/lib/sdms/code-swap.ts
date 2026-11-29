import "server-only";

import { randomUUID } from "node:crypto";

import { getAdminAuth } from "@/lib/firebase/admin";
import { prisma } from "@/lib/prisma";
import { authEmailForCode } from "@/lib/sdms/auth-email";
import type { Prisma } from "@/generated/prisma/client";

/**
 * Moving a student number to the student it really belongs to.
 *
 * A roster sheet sometimes has its names shifted by a row: the number a
 * student was given belongs to the name above it. The only honest fix is to
 * exchange the two numbers — the names stay with the people, the numbers swap
 * places. A number is bound to a sign-in account (`<code>@<domain>`), so the
 * two Firebase accounts exchange their addresses as well.
 */

export type CodeSwapOutcome = { ok: true; message: string } | { ok: false; error: string };

type Participant = {
  id: string;
  studentCode: string | null;
  email: string;
  displayName: string | null;
  nameAsImported: string | null;
};

type FirebaseAccount = { uid: string; email: string };

/** A free address, so two accounts can exchange theirs without a clash. */
function spareEmail(): string {
  const domain = process.env.NEXT_PUBLIC_STUDENT_EMAIL_DOMAIN?.trim();
  return `pending-swap-${randomUUID()}@${domain || "students.invalid"}`;
}

/** A free student number, so the unique index survives the exchange. */
function spareCode(): string {
  return `PENDING-${randomUUID().replace(/-/g, "").slice(0, 12).toUpperCase()}`;
}

async function loadParticipants(
  cohortId: string,
  sourceUserId: string,
  targetUserId: string,
): Promise<{ source: Participant; target: Participant } | { error: string }> {
  const users = (await prisma.user.findMany({
    where: { id: { in: [sourceUserId, targetUserId] } },
    select: {
      id: true,
      studentCode: true,
      email: true,
      displayName: true,
      nameAsImported: true,
    },
  })) as Participant[];
  const source = users.find((user: Participant) => user.id === sourceUserId);
  const target = users.find((user: Participant) => user.id === targetUserId);
  if (!source || !target) return { error: "One of these students is no longer on the roster" };
  if (!source.studentCode) return { error: "This student has no number to move" };
  if (!target.studentCode) return { error: "That student has no number to exchange" };
  if (source.studentCode === target.studentCode) {
    return { error: "Both students already have the same number" };
  }

  const members = (await prisma.cohortMember.findMany({
    where: { cohortId, userId: { in: [sourceUserId, targetUserId] }, status: "ACTIVE" },
    select: { userId: true },
  })) as Array<{ userId: string }>;
  const active = new Set(members.map((member: { userId: string }) => member.userId));
  if (!active.has(sourceUserId) || !active.has(targetUserId)) {
    return { error: "Both students must be active in this class" };
  }

  return { source, target };
}

async function firebaseUid(userId: string): Promise<string | null> {
  const identity = await prisma.authIdentity.findFirst({
    where: { userId, provider: "firebase" },
    select: { providerUid: true },
    orderBy: { createdAt: "asc" },
  });
  return identity?.providerUid ?? null;
}

async function firebaseAccount(
  auth: NonNullable<Awaited<ReturnType<typeof getAdminAuth>>>,
  userId: string,
): Promise<FirebaseAccount | { error: string }> {
  const uid = await firebaseUid(userId);
  if (!uid) return { error: "One of these students has no sign-in account to move" };
  try {
    const record = await auth.getUser(uid);
    return { uid, email: record.email ?? "" };
  } catch {
    return { error: "One of these students has no sign-in account to move" };
  }
}

/** Exchanges the two accounts' addresses, leaving both usable. */
async function exchangeFirebaseEmails(
  auth: NonNullable<Awaited<ReturnType<typeof getAdminAuth>>>,
  source: FirebaseAccount,
  target: FirebaseAccount,
  sourceEmail: string,
  targetEmail: string,
): Promise<{ ok: true } | { error: string }> {
  const spare = spareEmail();
  try {
    await auth.updateUser(source.uid, { email: spare });
    await auth.updateUser(target.uid, { email: sourceEmail });
    await auth.updateUser(source.uid, { email: targetEmail });
  } catch (error) {
    // Put both accounts back where they were before giving up.
    await Promise.allSettled([
      auth.updateUser(source.uid, { email: source.email }),
      auth.updateUser(target.uid, { email: target.email }),
    ]);
    const message = error instanceof Error ? error.message : String(error);
    return { error: `The sign-in accounts could not be updated: ${message}` };
  }
  return { ok: true };
}

/** Writes the exchange into the roster, keeping both students unclaimed. */
async function exchangeRosterRows(input: {
  cohortId: string;
  source: Participant;
  target: Participant;
  sourceEmail: string;
  targetEmail: string;
  actorId: string;
  schoolId: string;
}): Promise<{ ok: true } | { error: string }> {
  const { cohortId, source, target, sourceEmail, targetEmail, actorId, schoolId } = input;
  try {
    await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      // Both columns are unique, so each row moves aside first.
      await tx.user.update({
        where: { id: source.id },
        data: { studentCode: spareCode(), email: spareEmail() },
      });
      await tx.user.update({
        where: { id: target.id },
        data: { studentCode: spareCode(), email: spareEmail() },
      });

      await tx.user.update({
        where: { id: source.id },
        data: { studentCode: target.studentCode, email: sourceEmail },
      });
      await tx.user.update({
        where: { id: target.id },
        data: { studentCode: source.studentCode, email: targetEmail },
      });

      await tx.cohortMember.updateMany({
        where: { cohortId, userId: { in: [source.id, target.id] } },
        data: { claimedAt: null, claimedIpHash: null, mustChangePassword: true },
      });

      await tx.auditEvent.create({
        data: {
          schoolId,
          actorId,
          action: "CLAIM_DISPUTE_REASSIGNED",
          targetType: "CohortMember",
          targetId: source.id,
          metadata: {
            fromUserId: source.id,
            toUserId: target.id,
            fromCode: source.studentCode,
            toCode: target.studentCode,
          },
        },
      });
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { error: `The roster could not be updated: ${message}` };
  }
  return { ok: true };
}

/**
 * Exchanges two students' numbers so the disputed one reaches its owner.
 *
 * The sign-in accounts exchange their addresses first: a number only works if
 * the account behind it still carries the matching address. If the roster then
 * refuses the write, the accounts are put back.
 */
export async function exchangeStudentCodes(input: {
  cohortId: string;
  sourceUserId: string;
  targetUserId: string;
  actorId: string;
  schoolId: string;
}): Promise<CodeSwapOutcome> {
  const participants = await loadParticipants(input.cohortId, input.sourceUserId, input.targetUserId);
  if ("error" in participants) return { ok: false, error: participants.error };

  const { source, target } = participants;
  const sourceEmail = authEmailForCode(target.studentCode as string);
  const targetEmail = authEmailForCode(source.studentCode as string);

  const auth = await getAdminAuth();
  if (auth) {
    const sourceAccount = await firebaseAccount(auth, source.id);
    if ("error" in sourceAccount) return { ok: false, error: sourceAccount.error };
    const targetAccount = await firebaseAccount(auth, target.id);
    if ("error" in targetAccount) return { ok: false, error: targetAccount.error };

    const exchanged = await exchangeFirebaseEmails(
      auth,
      sourceAccount,
      targetAccount,
      sourceEmail,
      targetEmail,
    );
    if ("error" in exchanged) return { ok: false, error: exchanged.error };

    const written = await exchangeRosterRows({
      cohortId: input.cohortId,
      source,
      target,
      sourceEmail,
      targetEmail,
      actorId: input.actorId,
      schoolId: input.schoolId,
    });
    if ("error" in written) {
      await Promise.allSettled([
        auth.updateUser(sourceAccount.uid, { email: sourceAccount.email }),
        auth.updateUser(targetAccount.uid, { email: targetAccount.email }),
      ]);
      return { ok: false, error: written.error };
    }
  } else {
    const written = await exchangeRosterRows({
      cohortId: input.cohortId,
      source,
      target,
      sourceEmail,
      targetEmail,
      actorId: input.actorId,
      schoolId: input.schoolId,
    });
    if ("error" in written) return { ok: false, error: written.error };
  }

  return {
    ok: true,
    message: `${source.studentCode} and ${target.studentCode} were exchanged.`,
  };
}
