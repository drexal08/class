"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { runAction } from "@/lib/auth/guards";
import { getAdminAuth } from "@/lib/firebase/admin";
import { prisma } from "@/lib/prisma";
import { requireSuperuser } from "@/lib/sdms/access";
import type { ActionState } from "@/lib/types";

const mergeAccountSchema = z.object({
  primaryUserId: z.string().min(1),
  duplicateUserId: z.string().min(1),
  confirmation: z.literal("MERGE"),
});

type Transaction = import("@/generated/prisma/client").Prisma.TransactionClient;

/**
 * Merging two accounts into one.
 *
 * The duplicate is never deleted — it is archived with its email replaced, so
 * the row that held the marks stays in the database and the history can be
 * read. Everything that pointed at the duplicate is moved to the account that
 * is kept.
 *
 * Rows with a unique constraint that spans both accounts (a submission for
 * the same assignment, a mark for the same gradebook column) cannot both
 * survive. Where that happens the kept account's row wins and the duplicate's
 * row goes, because the kept account is the one the school already uses.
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
      confirmation: formData.get("confirmation"),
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
        select: {
          id: true,
          email: true,
          displayName: true,
          role: true,
          platformRole: true,
          studentCode: true,
          nameAsImported: true,
          contactEmail: true,
          archivedAt: true,
        },
      }),
      prisma.user.findUnique({
        where: { id: duplicateUserId },
        select: {
          id: true,
          email: true,
          displayName: true,
          role: true,
          platformRole: true,
          studentCode: true,
          nameAsImported: true,
          contactEmail: true,
          archivedAt: true,
        },
      }),
    ]);
    if (!primary || !duplicate) {
      return { error: "One or both of those accounts is no longer there" };
    }
    if (primary.archivedAt || duplicate.archivedAt) {
      return { error: "An archived account cannot be merged" };
    }
    if (primary.platformRole === "SUPERUSER" || duplicate.platformRole === "SUPERUSER") {
      return { error: "A superuser account is never merged" };
    }
    if (
      primary.role === "STUDENT" &&
      duplicate.role === "STUDENT" &&
      primary.studentCode &&
      duplicate.studentCode &&
      primary.studentCode !== duplicate.studentCode
    ) {
      return { error: "Two different student codes cannot be merged" };
    }

    const result = await prisma.$transaction(
      async (tx: Transaction) => {
        const summary = {
          classes: 0,
          enrolments: 0,
          submissions: 0,
          attendance: 0,
          grades: 0,
          schools: 0,
          cohorts: 0,
          identities: 0,
          discarded: 0,
        };

      // The classes the duplicate owned change hands first, so that the
      // rows below — which hang off those classes — are already in place.
      const ownedCourses = await tx.course.findMany({
        where: { teacherId: duplicateUserId },
        select: { id: true },
      });
      await tx.course.updateMany({
        where: { teacherId: duplicateUserId },
        data: { teacherId: primaryUserId },
      });
      summary.classes = ownedCourses.length;

      // Enrolments are unique per person and class: the kept row wins.
      const enrolments = await tx.enrollment.findMany({
        where: { userId: duplicateUserId },
        select: { id: true, courseId: true, role: true, active: true },
      });
      for (const enrolment of enrolments) {
        const existing = await tx.enrollment.findUnique({
          where: {
            userId_courseId: { userId: primaryUserId, courseId: enrolment.courseId },
          },
        });
        if (!existing) {
          await tx.enrollment.update({
            where: { id: enrolment.id },
            data: { userId: primaryUserId },
          });
          summary.enrolments += 1;
          continue;
        }
        if (!existing.active && enrolment.active) {
          await tx.enrollment.update({
            where: { id: existing.id },
            data: { active: true, leftAt: null },
          });
        }
        if (enrolment.role === "TEACHER" && existing.role === "STUDENT") {
          await tx.enrollment.update({
            where: { id: existing.id },
            data: { role: "TEACHER" },
          });
        }
        await tx.enrollment.delete({ where: { id: enrolment.id } });
        summary.discarded += 1;
      }

      summary.submissions = await moveUniqueRows(
        tx,
        duplicateUserId,
        primaryUserId,
        (studentId) => tx.submission.findMany({ where: { studentId }, select: { id: true, assignmentId: true } }),
        (id) => tx.submission.delete({ where: { id } }),
        (id, studentId) => tx.submission.update({ where: { id }, data: { studentId } }),
        (studentId, row) =>
          tx.submission.findUnique({
            where: {
              assignmentId_studentId: {
                assignmentId: row.assignmentId,
                studentId,
              },
            },
          }),
      );

      summary.attendance = await moveUniqueRows(
        tx,
        duplicateUserId,
        primaryUserId,
        (studentId) =>
          tx.attendanceRecord.findMany({
            where: { studentId },
            select: { id: true, sessionId: true },
          }),
        (id) => tx.attendanceRecord.delete({ where: { id } }),
        (id, studentId) =>
          tx.attendanceRecord.update({ where: { id }, data: { studentId } }),
        (studentId, row) =>
          tx.attendanceRecord.findUnique({
            where: {
              sessionId_studentId: { sessionId: row.sessionId, studentId },
            },
          }),
      );

      summary.grades = await moveUniqueRows(
        tx,
        duplicateUserId,
        primaryUserId,
        (studentId) =>
          tx.gradeScore.findMany({
            where: { studentId },
            select: { id: true, gradeItemId: true },
          }),
        (id) => tx.gradeScore.delete({ where: { id } }),
        (id, studentId) => tx.gradeScore.update({ where: { id }, data: { studentId } }),
        (studentId, row) =>
          tx.gradeScore.findUnique({
            where: {
              gradeItemId_studentId: { gradeItemId: row.gradeItemId, studentId },
            },
          }),
      );

      // Report comments are unique per student, course and term.
      const reports = await tx.reportComment.findMany({
        where: { studentId: duplicateUserId },
        select: { id: true, courseId: true, termId: true },
      });
      for (const report of reports) {
        const existing = await tx.reportComment.findUnique({
          where: {
            courseId_termId_studentId: {
              courseId: report.courseId,
              termId: report.termId,
              studentId: primaryUserId,
            },
          },
        });
        if (existing) {
          await tx.reportComment.delete({ where: { id: report.id } });
          summary.discarded += 1;
        }
      }
      await tx.reportComment.updateMany({
        where: { studentId: duplicateUserId },
        data: { studentId: primaryUserId },
      });
      await tx.reportComment.updateMany({
        where: { authorId: duplicateUserId },
        data: { authorId: primaryUserId },
      });

      // Everything that only points at a person moves wholesale.
      await tx.attendanceSession.updateMany({
        where: { markedById: duplicateUserId },
        data: { markedById: primaryUserId },
      });
      await tx.announcement.updateMany({
        where: { authorId: duplicateUserId },
        data: { authorId: primaryUserId },
      });
      await tx.comment.updateMany({
        where: { authorId: duplicateUserId },
        data: { authorId: primaryUserId },
      });
      await tx.attachment.updateMany({
        where: { uploadedById: duplicateUserId },
        data: { uploadedById: primaryUserId },
      });
      await tx.notification.updateMany({
        where: { userId: duplicateUserId },
        data: { userId: primaryUserId },
      });
      await tx.attendanceRequest.updateMany({
        where: { studentId: duplicateUserId },
        data: { studentId: primaryUserId },
      });
      await tx.attendanceRequest.updateMany({
        where: { decidedById: duplicateUserId },
        data: { decidedById: primaryUserId },
      });
      await tx.bridgeEstimate.updateMany({
        where: { userId: duplicateUserId },
        data: { userId: primaryUserId },
      });

      // The bridge profile is keyed by the person, so only one can survive.
      const bridgeProfile = await tx.bridgeProfile.findUnique({
        where: { userId: duplicateUserId },
      });
      if (bridgeProfile) {
        const keptProfile = await tx.bridgeProfile.findUnique({
          where: { userId: primaryUserId },
        });
        if (keptProfile) {
          await tx.bridgeProfile.delete({ where: { userId: duplicateUserId } });
          summary.discarded += 1;
        } else if (
          bridgeProfile.username &&
          (await tx.bridgeProfile.findUnique({
            where: { username: bridgeProfile.username },
          }))
        ) {
          // The name is taken by somebody else: keep the profile, drop the
          // name rather than fail the whole merge.
          await tx.bridgeProfile.update({
            where: { userId: duplicateUserId },
            data: { userId: primaryUserId, username: null },
          });
        } else {
          await tx.bridgeProfile.update({
            where: { userId: duplicateUserId },
            data: { userId: primaryUserId },
          });
        }
      }

      // A claimed legacy student row belongs to one person only.
      const legacyClaim = await tx.bridgeLegacyStudent.findUnique({
        where: { claimedByUserId: duplicateUserId },
      });
      if (legacyClaim) {
        const keptClaim = await tx.bridgeLegacyStudent.findUnique({
          where: { claimedByUserId: primaryUserId },
        });
        await tx.bridgeLegacyStudent.update({
          where: { id: legacyClaim.id },
          data: { claimedByUserId: keptClaim ? null : primaryUserId },
        });
      }

      // School membership: the kept membership wins, and keeps its rights.
      const schoolMemberships = await tx.schoolMember.findMany({
        where: { userId: duplicateUserId },
      });
      for (const membership of schoolMemberships) {
        const existing = await tx.schoolMember.findUnique({
          where: {
            schoolId_userId: {
              schoolId: membership.schoolId,
              userId: primaryUserId,
            },
          },
        });
        if (!existing) {
          await tx.schoolMember.update({
            where: { id: membership.id },
            data: { userId: primaryUserId },
          });
          summary.schools += 1;
          continue;
        }
        if (membership.role === "ADMIN" && existing.role === "TEACHER") {
          await tx.schoolMember.update({
            where: { id: existing.id },
            data: { role: "ADMIN" },
          });
        }
        if (membership.status === "ACTIVE" && existing.status !== "ACTIVE") {
          await tx.schoolMember.update({
            where: { id: existing.id },
            data: { status: "ACTIVE" },
          });
        }
        await tx.schoolMember.delete({ where: { id: membership.id } });
        summary.discarded += 1;
      }

      // Cohort membership: the kept membership wins, and keeps the claim.
      const cohortMemberships = await tx.cohortMember.findMany({
        where: { userId: duplicateUserId },
      });
      for (const membership of cohortMemberships) {
        const existing = await tx.cohortMember.findUnique({
          where: {
            cohortId_userId: {
              cohortId: membership.cohortId,
              userId: primaryUserId,
            },
          },
        });
        if (!existing) {
          await tx.cohortMember.update({
            where: { id: membership.id },
            data: { userId: primaryUserId },
          });
          summary.cohorts += 1;
          continue;
        }
        if (membership.status === "ACTIVE" && existing.status !== "ACTIVE") {
          await tx.cohortMember.update({
            where: { id: existing.id },
            data: { status: "ACTIVE" },
          });
        }
        if (membership.claimedAt && !existing.claimedAt) {
          await tx.cohortMember.update({
            where: { id: existing.id },
            data: {
              claimedAt: membership.claimedAt,
              claimedIpHash: membership.claimedIpHash,
            },
          });
        }
        if (membership.mustChangePassword && !existing.mustChangePassword) {
          await tx.cohortMember.update({
            where: { id: existing.id },
            data: { mustChangePassword: true },
          });
        }
        await tx.cohortMember.delete({ where: { id: membership.id } });
        summary.discarded += 1;
      }

      // Sign-in identities: one identity belongs to one account.
      const identities = await tx.authIdentity.findMany({
        where: { userId: duplicateUserId },
      });
      for (const identity of identities) {
        const existing = await tx.authIdentity.findUnique({
          where: {
            provider_projectId_providerUid: {
              provider: identity.provider,
              projectId: identity.projectId,
              providerUid: identity.providerUid,
            },
          },
        });
        if (existing) {
          await tx.authIdentity.delete({ where: { id: identity.id } });
          summary.discarded += 1;
          continue;
        }
        await tx.authIdentity.update({
          where: { id: identity.id },
          data: { userId: primaryUserId },
        });
        summary.identities += 1;
      }

      // The duplicate is archived rather than deleted: the row that held the
      // marks stays, and the email is freed for a future import.
      await tx.user.update({
        where: { id: duplicateUserId },
        data: {
          archivedAt: new Date(),
          email: `merged-${duplicateUserId}@archived.invalid`,
          studentCode: null,
        },
      });

      // The kept account inherits what it did not have. A student number in
      // particular has to survive the merge: it is how the student signs in.
      await tx.user.update({
        where: { id: primaryUserId },
        data: {
          studentCode: primary.studentCode ?? duplicate.studentCode,
          nameAsImported: primary.nameAsImported ?? duplicate.nameAsImported,
          contactEmail: primary.contactEmail ?? duplicate.contactEmail,
          displayName: primary.displayName ?? duplicate.displayName,
        },
      });

      await tx.auditEvent.create({
        data: {
          actorId: actor.id,
          action: "ACCOUNT_MERGED",
          targetType: "User",
          targetId: primaryUserId,
          metadata: {
            mergedUserId: duplicateUserId,
            mergedEmail: duplicate.email,
            mergedName: duplicate.displayName,
            ...summary,
          },
        },
      });

        return summary;
      },
      // A merge touches every table a person appears in, and each row is
      // checked against the kept account before it moves. The default
      // five-second transaction timeout is not enough for that.
      { timeout: 60000, maxWait: 20000 },
    );

    // The sign-in door is closed after the transaction: a network call to
    // Firebase does not belong inside a database transaction.
    const admin = await getAdminAuth();
    if (admin) {
      try {
        await admin.revokeRefreshTokens(duplicateUserId);
      } catch {
        // The account has no Firebase session to revoke; nothing to do.
      }
    }

    revalidatePath("/platform");
    revalidatePath("/admin");
    revalidatePath("/dashboard");

    const moved =
      result.classes +
      result.enrolments +
      result.submissions +
      result.attendance +
      result.grades +
      result.schools +
      result.cohorts +
      result.identities;

    return {
      success: true,
      message: `Merged ${duplicate.displayName || duplicate.email} into ${
        primary.displayName || primary.email
      }. ${moved} row${moved === 1 ? "" : "s"} moved${
        result.discarded > 0
          ? `, ${result.discarded} duplicate row${
              result.discarded === 1 ? "" : "s"
            } discarded`
          : ""
      }.`,
    };
  });
}

/**
 * Moves rows that are unique per person and something else.
 *
 * The kept account's row wins when both accounts already have one, because
 * the kept account is the one the school is using.
 */
async function moveUniqueRows<Row extends { id: string }>(
  tx: Transaction,
  duplicateUserId: string,
  primaryUserId: string,
  read: (studentId: string) => Promise<Row[]>,
  remove: (id: string) => Promise<unknown>,
  move: (id: string, studentId: string) => Promise<unknown>,
  findKept: (studentId: string, row: Row) => Promise<unknown>,
): Promise<number> {
  const rows = await read(duplicateUserId);
  let moved = 0;
  for (const row of rows) {
    const kept = await findKept(primaryUserId, row);
    if (kept) {
      await remove(row.id);
      continue;
    }
    await move(row.id, primaryUserId);
    moved += 1;
  }
  return moved;
}
