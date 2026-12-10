"use server";

import { revalidatePath } from "next/cache";

import { runAction } from "@/lib/auth/guards";
import { closeFirebaseAccounts } from "@/lib/firebase/delete-accounts";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import { requireCohortOwner } from "@/lib/sdms/access";
import { accountLeavesWithCohort } from "@/lib/sdms/cohort-accounts";
import { deleteCourses } from "@/lib/sdms/delete-courses";
import { COHORT_DELETION_PHRASE } from "@/lib/sdms/deletion-phrases";
import type { ActionState } from "@/lib/types";

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

type CohortMemberRow = {
  userId: string;
  user: {
    id: string;
    email: string;
    role: string;
    isAdmin: boolean;
    platformRole: string;
    identities: Array<{ providerUid: string }>;
    cohortMemberships: Array<{ id: string }>;
    schoolMemberships: Array<{ id: string }>;
    _count: { createdCourses: number; markedSessions: number };
  };
};

/**
 * Deletes a cohort, its classes and the accounts that belong only to it.
 *
 * The owner of a cohort and the school's admins may do this; an ordinary
 * teacher of the school may not. The members are more than rows: each one has
 * a Firebase sign-in account. Those are deleted too, otherwise a deleted
 * cohort leaves a working door into a class that no longer exists. A member
 * who is still on another cohort or on staff keeps their account and only
 * loses this membership.
 */
export async function deleteCohortAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return runAction(async () => {
    const cohortId = String(formData.get("cohortId") ?? "");
    const { cohort, user } = await requireCohortOwner(cohortId);

    const typed = String(formData.get("confirmation") ?? "")
      .trim()
      .toUpperCase();
    if (typed !== COHORT_DELETION_PHRASE) {
      return { error: `Type ${COHORT_DELETION_PHRASE} to confirm.` };
    }

    const [memberRows, classes] = (await Promise.all([
      prisma.cohortMember.findMany({
        where: { cohortId },
        select: {
          userId: true,
          user: {
            select: {
              id: true,
              email: true,
              role: true,
              isAdmin: true,
              platformRole: true,
              identities: {
                where: { provider: "firebase" },
                select: { providerUid: true },
              },
              cohortMemberships: {
                where: { cohortId: { not: cohortId } },
                select: { id: true },
                take: 1,
              },
              schoolMemberships: { select: { id: true }, take: 1 },
              _count: { select: { createdCourses: true, markedSessions: true } },
            },
          },
        },
      }),
      prisma.course.count({ where: { cohortId } }),
    ])) as [CohortMemberRow[], number];

    const members = memberRows.length;
    const leaving = memberRows.filter(({ user: member }) =>
      accountLeavesWithCohort({
        role: member.role,
        isAdmin: member.isAdmin,
        platformRole: member.platformRole,
        otherCohortMemberships: member.cohortMemberships.length,
        schoolMemberships: member.schoolMemberships.length,
        ownedCourses: member._count.createdCourses,
        markedSessions: member._count.markedSessions,
      }),
    );

    // Firebase goes first: if a sign-in account cannot be closed, the cohort
    // is left intact so the admin can fix the configuration and retry. The
    // database stays authoritative and a retry finds the already-closed
    // Firebase accounts as absent, not as failures.
    const cleanup = await closeFirebaseAccounts(
      leaving.map(({ user: member }) => ({
        id: member.id,
        email: member.email,
        identities: member.identities.map((identity) => identity.providerUid),
      })),
    );
    if (!cleanup.configured && cleanup.failed > 0) {
      // Without credentials nothing can be closed. Deleting the rows anyway
      // would leave every student with a working sign-in for a class that no
      // longer exists, so the cohort stays until this is fixed.
      return {
        error:
          "This deployment has no Firebase service account, so the sign-in accounts cannot be closed. The cohort was not deleted; add FIREBASE_SERVICE_ACCOUNT_KEY and try again.",
      };
    }
    if (cleanup.failed > 0) {
      return {
        error: `Could not close ${plural(cleanup.failed, "Firebase sign-in account", "Firebase sign-in accounts")}. The cohort was not deleted; check the Firebase service account and try again.`,
      };
    }

    const deletedAccountIds = leaving.map(({ userId }) => userId);

    // The homeroom course points back at the cohort, so that link is cleared
    // before the cohort goes.
    const deletedAccounts = await prisma.$transaction(
      async (tx: Prisma.TransactionClient) => {
        await tx.cohort.update({
          where: { id: cohortId },
          data: { homeroomCourseId: null },
        });
        await deleteCourses(tx, { cohortId });
        await tx.cohort.delete({ where: { id: cohortId } });
        const accounts = await tx.user.deleteMany({
          where: { id: { in: deletedAccountIds } },
        });

        await tx.auditEvent.create({
          data: {
            schoolId: cohort.schoolId,
            actorId: user.id,
            action: "COHORT_DELETED",
            targetType: "Cohort",
            targetId: cohortId,
            metadata: {
              label: cohort.label,
              members,
              classes,
              accountsDeleted: accounts.count,
              accountsKept: members - accounts.count,
              firebaseConfigured: cleanup.configured,
              firebaseAccountsClosed: cleanup.closed,
              firebaseAccountsMissing: cleanup.missing,
            },
          },
        });
        return accounts.count;
      },
    );

    const kept = members - deletedAccounts;
    const parts = [
      `Deleted ${cohort.label} with ${plural(members, "member", "members")} and ${plural(classes, "class", "classes")}.`,
    ];
    if (deletedAccounts > 0) {
      parts.push(
        `${plural(deletedAccounts, "student account", "student accounts")} deleted${
          cleanup.configured
            ? ` and ${plural(cleanup.closed, "Firebase sign-in account", "Firebase sign-in accounts")} closed`
            : ""
        }.`,
      );
    }
    if (cleanup.missing > 0) {
      parts.push(
        `${plural(cleanup.missing, "student had no Firebase sign-in account", "students had no Firebase sign-in account")} to close.`,
      );
    }
    if (kept > 0) {
      parts.push(
        `${plural(kept, "account", "accounts")} kept because ${kept === 1 ? "it is" : "they are"} still in another class or on staff.`,
      );
    }

    revalidatePath("/admin");
    revalidatePath(`/admin/cohort/${cohortId}`);
    return {
      success: true,
      message: parts.join(" "),
    };
  });
}
