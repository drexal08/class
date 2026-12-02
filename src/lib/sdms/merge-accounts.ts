import type { Prisma } from "@/generated/prisma/client";

import {
  moveBridgeData,
  moveCohortMemberships,
  moveIdentities,
  moveSchoolMemberships,
} from "./merge-memberships";

export type Transaction = Prisma.TransactionClient;

/** What a merge moved, and what it had to throw away. */
export type MergeSummary = {
  classes: number;
  enrolments: number;
  submissions: number;
  attendance: number;
  grades: number;
  schools: number;
  cohorts: number;
  identities: number;
  discarded: number;
};

/** The two accounts, as far as the merge is concerned. */
export type MergeAccount = {
  id: string;
  email: string;
  displayName: string | null;
  studentCode: string | null;
  nameAsImported: string | null;
  contactEmail: string | null;
};

export type MergeInput = {
  primary: MergeAccount;
  duplicate: MergeAccount;
  actorId: string;
};

/**
 * Moves everything attached to the duplicate onto the account that is kept.
 *
 * Rows with a unique constraint that spans both accounts (a submission for
 * the same assignment, a mark for the same gradebook column) cannot both
 * survive. Where that happens the kept account's row wins and the duplicate's
 * row goes, because the kept account is the one the school already uses.
 *
 * The duplicate itself is archived rather than deleted: the row that held the
 * marks stays in the database, and the email is freed for a future import.
 */
export async function mergeAccounts(
  tx: Transaction,
  input: MergeInput,
): Promise<MergeSummary> {
  const summary = emptySummary();

  await moveOwnedClasses(tx, input, summary);
  await moveEnrolments(tx, input, summary);
  summary.submissions = await moveSubmissions(tx, input);
  summary.attendance = await moveAttendance(tx, input);
  summary.grades = await moveGrades(tx, input);
  await moveReportComments(tx, input, summary);
  await movePlainRelations(tx, input);
  await moveBridgeData(tx, input, summary);
  await moveSchoolMemberships(tx, input, summary);
  await moveCohortMemberships(tx, input, summary);
  await moveIdentities(tx, input, summary);
  await archiveDuplicate(tx, input.duplicate.id);
  await inheritMissingFields(tx, input);
  await writeAuditEvent(tx, input, summary);

  return summary;
}

function emptySummary(): MergeSummary {
  return {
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
}

/** The classes the duplicate owned change hands first, so that the rows
 * below — which hang off those classes — are already in place. */
async function moveOwnedClasses(
  tx: Transaction,
  { primary, duplicate }: MergeInput,
  summary: MergeSummary,
): Promise<void> {
  const ownedCourses = await tx.course.findMany({
    where: { teacherId: duplicate.id },
    select: { id: true },
  });
  await tx.course.updateMany({
    where: { teacherId: duplicate.id },
    data: { teacherId: primary.id },
  });
  summary.classes = ownedCourses.length;
}

/** Enrolments are unique per person and class: the kept row wins. */
async function moveEnrolments(
  tx: Transaction,
  { primary, duplicate }: MergeInput,
  summary: MergeSummary,
): Promise<void> {
  const enrolments = await tx.enrollment.findMany({
    where: { userId: duplicate.id },
    select: { id: true, courseId: true, role: true, active: true },
  });

  for (const enrolment of enrolments) {
    const existing = await tx.enrollment.findUnique({
      where: {
        userId_courseId: { userId: primary.id, courseId: enrolment.courseId },
      },
    });
    if (!existing) {
      await tx.enrollment.update({
        where: { id: enrolment.id },
        data: { userId: primary.id },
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
}

async function moveSubmissions(
  tx: Transaction,
  { primary, duplicate }: MergeInput,
): Promise<number> {
  return moveUniqueRows(
    tx,
    duplicate.id,
    primary.id,
    (studentId) =>
      tx.submission.findMany({
        where: { studentId },
        select: { id: true, assignmentId: true },
      }),
    (id) => tx.submission.delete({ where: { id } }),
    (id, studentId) =>
      tx.submission.update({ where: { id }, data: { studentId } }),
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
}

async function moveAttendance(
  tx: Transaction,
  { primary, duplicate }: MergeInput,
): Promise<number> {
  return moveUniqueRows(
    tx,
    duplicate.id,
    primary.id,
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
}

async function moveGrades(
  tx: Transaction,
  { primary, duplicate }: MergeInput,
): Promise<number> {
  return moveUniqueRows(
    tx,
    duplicate.id,
    primary.id,
    (studentId) =>
      tx.gradeScore.findMany({
        where: { studentId },
        select: { id: true, gradeItemId: true },
      }),
    (id) => tx.gradeScore.delete({ where: { id } }),
    (id, studentId) =>
      tx.gradeScore.update({ where: { id }, data: { studentId } }),
    (studentId, row) =>
      tx.gradeScore.findUnique({
        where: {
          gradeItemId_studentId: { gradeItemId: row.gradeItemId, studentId },
        },
      }),
  );
}

/** Report comments are unique per student, course and term. */
async function moveReportComments(
  tx: Transaction,
  { primary, duplicate }: MergeInput,
  summary: MergeSummary,
): Promise<void> {
  const reports = await tx.reportComment.findMany({
    where: { studentId: duplicate.id },
    select: { id: true, courseId: true, termId: true },
  });

  for (const report of reports) {
    const existing = await tx.reportComment.findUnique({
      where: {
        courseId_termId_studentId: {
          courseId: report.courseId,
          termId: report.termId,
          studentId: primary.id,
        },
      },
    });
    if (existing) {
      await tx.reportComment.delete({ where: { id: report.id } });
      summary.discarded += 1;
    }
  }

  await tx.reportComment.updateMany({
    where: { studentId: duplicate.id },
    data: { studentId: primary.id },
  });
  await tx.reportComment.updateMany({
    where: { authorId: duplicate.id },
    data: { authorId: primary.id },
  });
}

/** Everything that only points at a person moves wholesale. */
async function movePlainRelations(
  tx: Transaction,
  { primary, duplicate }: MergeInput,
): Promise<void> {
  await tx.attendanceSession.updateMany({
    where: { markedById: duplicate.id },
    data: { markedById: primary.id },
  });
  await tx.announcement.updateMany({
    where: { authorId: duplicate.id },
    data: { authorId: primary.id },
  });
  await tx.comment.updateMany({
    where: { authorId: duplicate.id },
    data: { authorId: primary.id },
  });
  await tx.attachment.updateMany({
    where: { uploadedById: duplicate.id },
    data: { uploadedById: primary.id },
  });
  await tx.notification.updateMany({
    where: { userId: duplicate.id },
    data: { userId: primary.id },
  });
  await tx.attendanceRequest.updateMany({
    where: { studentId: duplicate.id },
    data: { studentId: primary.id },
  });
  await tx.attendanceRequest.updateMany({
    where: { decidedById: duplicate.id },
    data: { decidedById: primary.id },
  });
  await tx.bridgeEstimate.updateMany({
    where: { userId: duplicate.id },
    data: { userId: primary.id },
  });
  await tx.pendingAccountMerge.deleteMany({
    where: {
      OR: [
        { primaryUserId: primary.id },
        { duplicateUserId: primary.id },
        { primaryUserId: duplicate.id },
        { duplicateUserId: duplicate.id },
      ],
    },
  });
}

/** The duplicate is archived rather than deleted. */
async function archiveDuplicate(
  tx: Transaction,
  duplicateId: string,
): Promise<void> {
  await tx.user.update({
    where: { id: duplicateId },
    data: {
      archivedAt: new Date(),
      email: `merged-${duplicateId}@archived.invalid`,
      studentCode: null,
    },
  });
}

/**
 * The kept account inherits what it did not have.
 *
 * A student number in particular has to survive the merge: it is how the
 * student signs in.
 */
async function inheritMissingFields(
  tx: Transaction,
  { primary, duplicate }: MergeInput,
): Promise<void> {
  await tx.user.update({
    where: { id: primary.id },
    data: {
      studentCode: primary.studentCode ?? duplicate.studentCode,
      nameAsImported: primary.nameAsImported ?? duplicate.nameAsImported,
      contactEmail: primary.contactEmail ?? duplicate.contactEmail,
      displayName: primary.displayName ?? duplicate.displayName,
    },
  });
}

async function writeAuditEvent(
  tx: Transaction,
  { primary, duplicate, actorId }: MergeInput,
  summary: MergeSummary,
): Promise<void> {
  await tx.auditEvent.create({
    data: {
      actorId,
      action: "ACCOUNT_MERGED",
      targetType: "User",
      targetId: primary.id,
      metadata: {
        mergedUserId: duplicate.id,
        mergedEmail: duplicate.email,
        mergedName: duplicate.displayName,
        ...summary,
      },
    },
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
