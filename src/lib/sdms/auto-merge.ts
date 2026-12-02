import "server-only";

import type { Prisma } from "@/generated/prisma/client";
import { sessionUserSelect, type SessionUserRecord } from "@/lib/auth/identity";
import { prisma } from "@/lib/prisma";
import { mergeAccounts, type MergeAccount } from "./merge-accounts";
import { mergeBlocker } from "./merge-rules";
import { namesStronglyMatch } from "./name-match";

/**
 * Stages unique name matches after an import has created the SDMS identities.
 * Ambiguous names are deliberately left for a school admin to resolve.
 */
export async function stageNameMatchedGoogleAccounts(schoolId: string): Promise<number> {
  const [googleUsers, rosterUsers] = await Promise.all([
    prisma.user.findMany({
      where: {
        role: "STUDENT",
        authKind: "GOOGLE",
        studentCode: null,
        archivedAt: null,
        cohortMemberships: { none: { status: "ACTIVE" } },
      },
      select: { id: true, displayName: true, nameAsImported: true },
    }),
    prisma.user.findMany({
      where: {
        role: "STUDENT",
        studentCode: { not: null },
        archivedAt: null,
        cohortMemberships: {
          some: { status: "ACTIVE", cohort: { schoolId, archivedAt: null } },
        },
      },
      select: { id: true, displayName: true, nameAsImported: true },
    }),
  ]);

  let staged = 0;
  for (const googleUser of googleUsers) {
    await prisma.pendingAccountMerge.deleteMany({
      where: { schoolId, duplicateUserId: googleUser.id },
    });

    const matches = rosterUsers.filter((rosterUser: {
      id: string;
      displayName: string | null;
      nameAsImported: string | null;
    }) =>
      namesStronglyMatch(
        googleUser.displayName ?? googleUser.nameAsImported,
        rosterUser.nameAsImported ?? rosterUser.displayName,
      ),
    );
    const rosterUser = matches[0];
    if (matches.length !== 1 || !rosterUser) continue;

    await prisma.pendingAccountMerge.create({
      data: {
        schoolId,
        primaryUserId: rosterUser.id,
        duplicateUserId: googleUser.id,
        matchedName: googleUser.displayName ?? googleUser.nameAsImported ?? "",
      },
    });
    staged += 1;
  }
  return staged;
}

/** Merges a uniquely staged pre-roster Google student at their next login. */
export async function autoMergePendingGoogleStudent(
  duplicateUserId: string,
): Promise<SessionUserRecord | null> {
  return prisma.$transaction(async (tx: Prisma.TransactionClient) => {
    const candidates = await tx.pendingAccountMerge.findMany({
      where: { duplicateUserId },
      orderBy: { createdAt: "asc" },
      take: 2,
      select: { id: true, schoolId: true, primaryUserId: true },
    });
    if (candidates.length !== 1) return null;
    const candidate = candidates[0];
    if (!candidate) return null;

    // Claim the candidate row first. Concurrent sign-ins then cannot both
    // attempt to move the same Google identity.
    const claimed = await tx.pendingAccountMerge.deleteMany({
      where: { id: candidate.id },
    });
    if (claimed.count !== 1) return null;

    const [primary, duplicate, primaryRoster, duplicateRoster] = await Promise.all([
      tx.user.findUnique({
        where: { id: candidate.primaryUserId },
        select: mergeAccountSelect,
      }),
      tx.user.findUnique({
        where: { id: duplicateUserId },
        select: mergeAccountSelect,
      }),
      tx.cohortMember.findFirst({
        where: {
          userId: candidate.primaryUserId,
          status: "ACTIVE",
          cohort: { schoolId: candidate.schoolId, archivedAt: null },
        },
        select: { id: true },
      }),
      tx.cohortMember.findFirst({
        where: { userId: duplicateUserId, status: "ACTIVE" },
        select: { id: true },
      }),
    ]);

    if (
      !primary ||
      !duplicate ||
      !primaryRoster ||
      duplicateRoster ||
      primary.role !== "STUDENT" ||
      !primary.studentCode ||
      duplicate.role !== "STUDENT" ||
      duplicate.authKind !== "GOOGLE" ||
      duplicate.studentCode ||
      primary.archivedAt ||
      duplicate.archivedAt
    ) {
      return null;
    }

    const blocked = mergeBlocker({
      primary: {
        role: primary.role,
        platformRole: primary.platformRole,
        studentCode: primary.studentCode,
        archived: false,
        onRoster: true,
      },
      duplicate: {
        role: duplicate.role,
        platformRole: duplicate.platformRole,
        studentCode: duplicate.studentCode,
        archived: false,
        onRoster: false,
      },
    });
    if (blocked) return null;

    await mergeAccounts(tx, {
      primary: toMergeAccount(primary),
      duplicate: toMergeAccount(duplicate),
      actorId: primary.id,
    });

    const claimedAt = new Date();
    const claim = await tx.cohortMember.updateMany({
      where: {
        userId: primary.id,
        status: "ACTIVE",
        claimedAt: null,
        cohort: { schoolId: candidate.schoolId },
      },
      data: {
        claimedAt,
        claimedIpHash: null,
        lastSignInAt: claimedAt,
        mustChangePassword: false,
      },
    });
    if (claim.count > 0) {
      await tx.auditEvent.create({
        data: {
          schoolId: candidate.schoolId,
          actorId: primary.id,
          action: "STUDENT_AUTO_CLAIMED",
          targetType: "User",
          targetId: primary.id,
          metadata: { method: "UNIQUE_GOOGLE_NAME_MATCH" },
        },
      });
    }

    const merged = await tx.user.findUnique({
      where: { id: primary.id },
      select: sessionUserSelect,
    });
    return merged as SessionUserRecord | null;
  }, { timeout: 60000, maxWait: 20000 });
}

const mergeAccountSelect = {
  id: true,
  email: true,
  displayName: true,
  studentCode: true,
  nameAsImported: true,
  contactEmail: true,
  role: true,
  platformRole: true,
  authKind: true,
  archivedAt: true,
} as const;

type MergeAccountRow = Prisma.UserGetPayload<{ select: typeof mergeAccountSelect }>;

function toMergeAccount(account: MergeAccountRow): MergeAccount {
  return {
    id: account.id,
    email: account.email,
    displayName: account.displayName,
    studentCode: account.studentCode,
    nameAsImported: account.nameAsImported,
    contactEmail: account.contactEmail,
  };
}
