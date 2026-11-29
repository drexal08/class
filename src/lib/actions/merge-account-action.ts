"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { runAction } from "@/lib/auth/guards";
import { getAdminAuth } from "@/lib/firebase/admin";
import { prisma } from "@/lib/prisma";
import { requireSuperuser } from "@/lib/sdms/access";
import {
  mergeAccounts,
  type MergeAccount,
  type MergeSummary,
  type Transaction,
} from "@/lib/sdms/merge-accounts";
import { mergeBlocker } from "@/lib/sdms/merge-rules";
import type { ActionState } from "@/lib/types";

const mergeAccountSchema = z.object({
  primaryUserId: z.string().min(1),
  duplicateUserId: z.string().min(1),
  confirmation: z.literal("MERGE"),
});

const accountSelect = {
  id: true,
  email: true,
  displayName: true,
  role: true,
  platformRole: true,
  studentCode: true,
  nameAsImported: true,
  contactEmail: true,
  archivedAt: true,
} as const;

/**
 * Merging two accounts into one.
 *
 * The duplicate is never deleted — it is archived with its email replaced, so
 * the row that held the marks stays in the database and the history can be
 * read. Everything that pointed at the duplicate is moved to the account that
 * is kept.
 */
export async function mergeAccountsAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return runAction(async () => {
    const actor = await requireSuperuser();

    const parsed = mergeAccountSchema.safeParse({
      primaryUserId: formData.get("primaryUserId"),
      duplicateUserId: formData.get("duplicateUserId"),
      // The word is a safety check, not a spelling test.
      confirmation: String(formData.get("confirmation") ?? "")
        .trim()
        .toUpperCase(),
    });
    if (!parsed.success) {
      return { error: parsed.error.issues[0]?.message ?? "Invalid request" };
    }

    const { primaryUserId, duplicateUserId } = parsed.data;
    if (primaryUserId === duplicateUserId) {
      return { error: "An account cannot be merged into itself" };
    }

    const [primary, duplicate] = await Promise.all([
      prisma.user.findUnique({
        where: { id: primaryUserId },
        select: accountSelect,
      }),
      prisma.user.findUnique({
        where: { id: duplicateUserId },
        select: accountSelect,
      }),
    ]);
    if (!primary || !duplicate) {
      return { error: "One or both of those accounts is no longer there" };
    }

    const blocked = await blockedByRule(primary, duplicate);
    if (blocked) {
      return { error: blocked };
    }

    const result = await prisma.$transaction(
      async (tx: Transaction) =>
        mergeAccounts(tx, {
          primary: toMergeAccount(primary),
          duplicate: toMergeAccount(duplicate),
          actorId: actor.id,
        }),
      // A merge touches every table a person appears in, and each row is
      // checked against the kept account before it moves. The default
      // five-second transaction timeout is not enough for that.
      { timeout: 60000, maxWait: 20000 },
    );

    // The sign-in door is closed after the transaction: a network call to
    // Firebase does not belong inside a database transaction.
    await revokeSessions(duplicateUserId);

    revalidatePath("/platform");
    revalidatePath("/admin");
    revalidatePath("/dashboard");

    return {
      success: true,
      message: mergeMessage(primary, duplicate, result),
    };
  });
}

/**
 * The rule that keeps two students apart is the number they are on the roster
 * with. A row that has left the roster — an absentee, or a roster imported
 * twice with a different number — has no live student behind it.
 */
async function blockedByRule(
  primary: {
    id: string;
    role: string;
    platformRole: string;
    studentCode: string | null;
    archivedAt: Date | null;
  },
  duplicate: {
    id: string;
    role: string;
    platformRole: string;
    studentCode: string | null;
    archivedAt: Date | null;
  },
): Promise<string | null> {
  const [primaryOnRoster, duplicateOnRoster] = await Promise.all([
    prisma.cohortMember.findFirst({
      where: { userId: primary.id, status: "ACTIVE" },
      select: { id: true },
    }),
    prisma.cohortMember.findFirst({
      where: { userId: duplicate.id, status: "ACTIVE" },
      select: { id: true },
    }),
  ]);

  return mergeBlocker({
    primary: {
      role: primary.role,
      platformRole: primary.platformRole,
      studentCode: primary.studentCode,
      archived: Boolean(primary.archivedAt),
      onRoster: Boolean(primaryOnRoster),
    },
    duplicate: {
      role: duplicate.role,
      platformRole: duplicate.platformRole,
      studentCode: duplicate.studentCode,
      archived: Boolean(duplicate.archivedAt),
      onRoster: Boolean(duplicateOnRoster),
    },
  });
}

/** The fields the merge itself needs from each account. */
function toMergeAccount(account: {
  id: string;
  email: string;
  displayName: string | null;
  studentCode: string | null;
  nameAsImported: string | null;
  contactEmail: string | null;
}): MergeAccount {
  return {
    id: account.id,
    email: account.email,
    displayName: account.displayName,
    studentCode: account.studentCode,
    nameAsImported: account.nameAsImported,
    contactEmail: account.contactEmail,
  };
}

/** Closes the duplicate's sign-in door. */
async function revokeSessions(userId: string): Promise<void> {
  const admin = await getAdminAuth();
  if (!admin) return;
  try {
    await admin.revokeRefreshTokens(userId);
  } catch {
    // The account has no Firebase session to revoke; nothing to do.
  }
}

/** The sentence the superuser reads when the merge is done. */
function mergeMessage(
  primary: { displayName: string | null; email: string; studentCode: string | null },
  duplicate: { displayName: string | null; email: string; studentCode: string | null },
  result: MergeSummary,
): string {
  const moved =
    result.classes +
    result.enrolments +
    result.submissions +
    result.attendance +
    result.grades +
    result.schools +
    result.cohorts +
    result.identities;

  const retiredNumber =
    duplicate.studentCode && duplicate.studentCode !== primary.studentCode
      ? ` Student number ${duplicate.studentCode} is retired.`
      : "";

  return `Merged ${duplicate.displayName || duplicate.email} into ${
    primary.displayName || primary.email
  }. ${moved} row${moved === 1 ? "" : "s"} moved${
    result.discarded > 0
      ? `, ${result.discarded} duplicate row${
          result.discarded === 1 ? "" : "s"
        } discarded`
      : ""
  }.${retiredNumber}`;
}
