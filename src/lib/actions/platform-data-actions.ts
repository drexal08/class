"use server";

import { revalidatePath } from "next/cache";

import type { Prisma } from "@/generated/prisma/client";
import { runAction } from "@/lib/auth/guards";
import { getAdminAuth } from "@/lib/firebase/admin";
import { prisma } from "@/lib/prisma";
import { DELETION_PHRASES } from "@/lib/sdms/deletion-phrases";
import { deleteCourses } from "@/lib/sdms/delete-courses";
import { requireSuperuser } from "@/lib/sdms/access";
import type { ActionState } from "@/lib/types";

/**
 * Platform-wide deletion.
 *
 * These are the platform console's most dangerous buttons, so they are
 * deliberately clumsy: the superuser types an exact phrase, the action says
 * what it will remove, and every run writes an audit row. Nothing here is
 * reachable without the superuser role, and the superuser's own account is
 * never in the blast radius.
 */

type AccountRow = { id: string; email: string };

async function confirm(
  formData: FormData,
  phrase: string,
): Promise<string | null> {
  const typed = String(formData.get("confirmation") ?? "")
    .trim()
    .toUpperCase();
  return typed === phrase ? null : `Type ${phrase} to confirm.`;
}

/**
 * Removes the Firebase accounts behind these email addresses.
 *
 * The database row is what the app reads, so the deletion is already done by
 * the time this runs; this only makes sure the sign-in door is closed too.
 *
 * A deployment without Firebase credentials **cannot** close anything, so it
 * reports every address as a failure instead of skipping the step quietly.
 * Skipping it is what let a deleted account keep working.
 */
async function closeFirebaseDoors(emails: string[]): Promise<{
  closed: number;
  failed: number;
}> {
  const auth = await getAdminAuth();
  if (!auth) return { closed: 0, failed: emails.length };
  let closed = 0;
  let failed = 0;
  for (const email of emails) {
    try {
      const record = await auth.getUserByEmail(email);
      await auth.deleteUser(record.uid);
      closed += 1;
    } catch (error) {
      // No Firebase account for this address; nothing to close. Anything
      // else is a failure to close a door that is still open.
      const code =
        typeof error === "object" && error !== null && "code" in error
          ? String((error as { code?: unknown }).code)
          : "";
      if (code !== "auth/user-not-found") failed += 1;
    }
  }
  return { closed, failed };
}

/**
 * Frees the rows that point at a user and would otherwise block the delete.
 *
 * A teacher owns their classes and marks the attendance sessions, so those
 * have to go (or change hands) before the account can be removed.
 */
async function releaseOwnedRows(
  userIds: string[],
  newOwnerId: string,
): Promise<number> {
  if (userIds.length === 0) return 0;
  return prisma.$transaction(async (tx: Prisma.TransactionClient) => {
    const sessions = await tx.attendanceSession.updateMany({
      where: { markedById: { in: userIds } },
      data: { markedById: newOwnerId },
    });
    const courses = await deleteCourses(tx, { teacherId: { in: userIds } });
    return sessions.count + courses.count;
  });
}

async function recordDeletion(
  actorId: string,
  action: string,
  metadata: Record<string, unknown>,
): Promise<void> {
  await prisma.auditEvent.create({
    data: {
      actorId,
      action,
      targetType: "Platform",
      metadata,
    },
  });
}

/** Deletes every student account and everything hanging off it. */
export async function deleteAllStudentsAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return runAction(async () => {
    const actor = await requireSuperuser();
    const problem = await confirm(formData, DELETION_PHRASES.students);
    if (problem) return { error: problem };

    const students = (await prisma.user.findMany({
      where: { role: "STUDENT" },
      select: { id: true, email: true },
    })) as AccountRow[];
    if (students.length === 0) {
      return { success: true, message: "There are no student accounts to delete." };
    }

    // Firebase goes first. Deleting the rows while the sign-in accounts stay
    // open leaves accounts that still work for a class that no longer
    // exists, so a failure here stops the deletion.
    const closed = await closeFirebaseDoors(
      students.map((student) => student.email),
    );
    if (closed.failed > 0) {
      return {
        error: `Could not close ${closed.failed} sign-in accounts. Nothing was deleted; check the Firebase service account and try again.`,
      };
    }

    await prisma.user.deleteMany({
      where: { id: { in: students.map((student) => student.id) } },
    });

    await recordDeletion(actor.id, "PLATFORM_STUDENTS_DELETED", {
      accounts: students.length,
      firebaseAccountsClosed: closed.closed,
    });
    revalidatePath("/platform");
    return {
      success: true,
      message: `Deleted ${students.length} student accounts and closed ${closed.closed} sign-in doors.`,
    };
  });
}

/** Deletes every teacher account, along with the classes they owned. */
export async function deleteAllTeachersAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return runAction(async () => {
    const actor = await requireSuperuser();
    const problem = await confirm(formData, DELETION_PHRASES.teachers);
    if (problem) return { error: problem };

    const teachers = (await prisma.user.findMany({
      where: { role: "TEACHER", platformRole: { not: "SUPERUSER" } },
      select: { id: true, email: true },
    })) as AccountRow[];
    if (teachers.length === 0) {
      return { success: true, message: "There are no teacher accounts to delete." };
    }

    const ids = teachers.map((teacher) => teacher.id);
    // Firebase first: the sign-in accounts must be closed before the rows
    // that describe them disappear.
    const closed = await closeFirebaseDoors(
      teachers.map((teacher) => teacher.email),
    );
    if (closed.failed > 0) {
      return {
        error: `Could not close ${closed.failed} sign-in accounts. Nothing was deleted; check the Firebase service account and try again.`,
      };
    }
    const released = await releaseOwnedRows(ids, actor.id);
    await prisma.user.deleteMany({ where: { id: { in: ids } } });

    await recordDeletion(actor.id, "PLATFORM_TEACHERS_DELETED", {
      accounts: teachers.length,
      rowsReleased: released,
      firebaseAccountsClosed: closed.closed,
    });
    revalidatePath("/platform");
    return {
      success: true,
      message: `Deleted ${teachers.length} teacher accounts and ${released} rows they owned.`,
    };
  });
}

/** Deletes the chosen teachers only. */
export async function deleteSelectedTeachersAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return runAction(async () => {
    const actor = await requireSuperuser();
    const problem = await confirm(formData, DELETION_PHRASES.teachersSelected);
    if (problem) return { error: problem };

    const ids = formData.getAll("userId").map(String).filter(Boolean);
    if (ids.length === 0) {
      return { error: "Choose at least one teacher." };
    }

    const teachers = (await prisma.user.findMany({
      where: {
        id: { in: ids },
        role: "TEACHER",
        platformRole: { not: "SUPERUSER" },
      },
      select: { id: true, email: true },
    })) as AccountRow[];
    if (teachers.length === 0) {
      return { error: "Those teachers are no longer there." };
    }

    const teacherIds = teachers.map((teacher) => teacher.id);
    // Firebase first: the sign-in accounts must be closed before the rows
    // that describe them disappear.
    const closed = await closeFirebaseDoors(
      teachers.map((teacher) => teacher.email),
    );
    if (closed.failed > 0) {
      return {
        error: `Could not close ${closed.failed} sign-in accounts. Nothing was deleted; check the Firebase service account and try again.`,
      };
    }
    const released = await releaseOwnedRows(teacherIds, actor.id);
    await prisma.user.deleteMany({ where: { id: { in: teacherIds } } });

    await recordDeletion(actor.id, "PLATFORM_TEACHERS_DELETED", {
      accounts: teachers.length,
      rowsReleased: released,
      firebaseAccountsClosed: closed.closed,
    });
    revalidatePath("/platform");
    return {
      success: true,
      message: `Deleted ${teachers.length} teacher accounts.`,
    };
  });
}

/** Deletes every account except the superusers. */
export async function deleteAllAccountsAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return runAction(async () => {
    const actor = await requireSuperuser();
    const problem = await confirm(formData, DELETION_PHRASES.accounts);
    if (problem) return { error: problem };

    const accounts = (await prisma.user.findMany({
      where: { platformRole: { not: "SUPERUSER" } },
      select: { id: true, email: true },
    })) as AccountRow[];
    if (accounts.length === 0) {
      return { success: true, message: "There are no accounts left to delete." };
    }

    const ids = accounts.map((account) => account.id);
    // Firebase first: the sign-in accounts must be closed before the rows
    // that describe them disappear.
    const closed = await closeFirebaseDoors(
      accounts.map((account) => account.email),
    );
    if (closed.failed > 0) {
      return {
        error: `Could not close ${closed.failed} sign-in accounts. Nothing was deleted; check the Firebase service account and try again.`,
      };
    }
    const released = await releaseOwnedRows(ids, actor.id);
    await prisma.user.deleteMany({ where: { id: { in: ids } } });

    await recordDeletion(actor.id, "PLATFORM_ACCOUNTS_DELETED", {
      accounts: accounts.length,
      rowsReleased: released,
      firebaseAccountsClosed: closed.closed,
    });
    revalidatePath("/platform");
    return {
      success: true,
      message: `Deleted ${accounts.length} accounts.`,
    };
  });
}

/** Deletes every class, with the work, marks and attendance inside it. */
export async function deleteAllClassesAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return runAction(async () => {
    const actor = await requireSuperuser();
    const problem = await confirm(formData, DELETION_PHRASES.classes);
    if (problem) return { error: problem };

    const courses = await prisma.course.count();
    if (courses === 0) {
      return { success: true, message: "There are no classes to delete." };
    }

    await prisma.$transaction((tx: Prisma.TransactionClient) => deleteCourses(tx, {}));
    await recordDeletion(actor.id, "PLATFORM_CLASSES_DELETED", { classes: courses });
    revalidatePath("/platform");
    return { success: true, message: `Deleted ${courses} classes.` };
  });
}

/** What one school deletion removed. */
type SchoolDeletion = {
  courses: number;
  cohorts: number;
  terms: number;
  members: number;
};

/**
 * Deletes one school and everything inside it.
 *
 * The database refuses to drop a school that still has a class or a term, so
 * both go first. The order matters: a class points at its cohort and at its
 * combination, and both of those point back at the school, so the classes are
 * removed before the cohorts and the cohorts before the school.
 *
 * The whole thing runs in one transaction. A half-finished deletion would
 * leave a school with its terms gone but its classes still in place, and the
 * operator would have no way to tell what had already happened.
 */
async function deleteSchoolContents(schoolId: string): Promise<SchoolDeletion> {
  return prisma.$transaction(async (tx: Prisma.TransactionClient) => {
    // A cohort's homeroom points at one of the school's classes. The link is
    // optional, so releasing it first breaks the cycle between the two.
    await tx.cohort.updateMany({
      where: { schoolId },
      data: { homeroomCourseId: null },
    });

    const courses = await deleteCourses(tx, { schoolId });
    const cohorts = await tx.cohort.deleteMany({ where: { schoolId } });
    const terms = await tx.term.deleteMany({ where: { schoolId } });
    const members = await tx.schoolMember.count({ where: { schoolId } });

    await tx.school.delete({ where: { id: schoolId } });

    return {
      courses: courses.count,
      cohorts: cohorts.count,
      terms: terms.count,
      members,
    };
  });
}

export async function deleteSchoolAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return runAction(async () => {
    const actor = await requireSuperuser();
    const problem = await confirm(formData, DELETION_PHRASES.school);
    if (problem) return { error: problem };

    const schoolId = String(formData.get("schoolId") ?? "");
    const school = await prisma.school.findUnique({
      where: { id: schoolId },
      select: { id: true, name: true },
    });
    if (!school) return { error: "That school is no longer there." };

    const removed = await deleteSchoolContents(schoolId);
    await recordDeletion(actor.id, "PLATFORM_SCHOOL_DELETED", {
      school: school.name,
      schoolId: school.id,
      membersRemoved: removed.members,
      coursesRemoved: removed.courses,
      cohortsRemoved: removed.cohorts,
      termsRemoved: removed.terms,
    });
    revalidatePath("/platform");
    return { success: true, message: `Deleted ${school.name} and everything in it.` };
  });
}

/** Deletes every school, with the classes, cohorts and members inside them. */
export async function deleteAllSchoolsAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return runAction(async () => {
    const actor = await requireSuperuser();
    const problem = await confirm(formData, DELETION_PHRASES.schools);
    if (problem) return { error: problem };

    const schools = await prisma.school.findMany({ select: { id: true } });
    if (schools.length === 0) {
      return { success: true, message: "There are no schools to delete." };
    }

    // One transaction for the lot, so a school that cannot be removed does not
    // leave the others half-deleted.
    await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      for (const school of schools) {
        await tx.cohort.updateMany({
          where: { schoolId: school.id },
          data: { homeroomCourseId: null },
        });
        await deleteCourses(tx, { schoolId: school.id });
        await tx.cohort.deleteMany({ where: { schoolId: school.id } });
        await tx.term.deleteMany({ where: { schoolId: school.id } });
        await tx.school.delete({ where: { id: school.id } });
      }
    });

    await recordDeletion(actor.id, "PLATFORM_SCHOOLS_DELETED", {
      schools: schools.length,
    });
    revalidatePath("/platform");
    return { success: true, message: `Deleted ${schools.length} schools.` };
  });
}
