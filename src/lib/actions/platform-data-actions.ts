"use server";

import { revalidatePath } from "next/cache";

import { runAction } from "@/lib/auth/guards";
import { getAdminAuth } from "@/lib/firebase/admin";
import { prisma } from "@/lib/prisma";
import { DELETION_PHRASES } from "@/lib/sdms/deletion-phrases";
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
 * A deployment without Firebase credentials simply skips this step.
 */
async function closeFirebaseDoors(emails: string[]): Promise<number> {
  const auth = await getAdminAuth();
  if (!auth) return 0;
  let closed = 0;
  for (const email of emails) {
    try {
      const record = await auth.getUserByEmail(email);
      await auth.deleteUser(record.uid);
      closed += 1;
    } catch {
      // No Firebase account for this address; nothing to close.
    }
  }
  return closed;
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
  const sessions = await prisma.attendanceSession.updateMany({
    where: { markedById: { in: userIds } },
    data: { markedById: newOwnerId },
  });
  const courses = await prisma.course.deleteMany({
    where: { teacherId: { in: userIds } },
  });
  return sessions.count + courses.count;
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

    await prisma.user.deleteMany({
      where: { id: { in: students.map((student) => student.id) } },
    });
    const closed = await closeFirebaseDoors(
      students.map((student) => student.email),
    );

    await recordDeletion(actor.id, "PLATFORM_STUDENTS_DELETED", {
      accounts: students.length,
      firebaseAccountsClosed: closed,
    });
    revalidatePath("/platform");
    return {
      success: true,
      message: `Deleted ${students.length} student accounts and closed ${closed} sign-in doors.`,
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
    const released = await releaseOwnedRows(ids, actor.id);
    await prisma.user.deleteMany({ where: { id: { in: ids } } });
    const closed = await closeFirebaseDoors(
      teachers.map((teacher) => teacher.email),
    );

    await recordDeletion(actor.id, "PLATFORM_TEACHERS_DELETED", {
      accounts: teachers.length,
      rowsReleased: released,
      firebaseAccountsClosed: closed,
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
    const released = await releaseOwnedRows(teacherIds, actor.id);
    await prisma.user.deleteMany({ where: { id: { in: teacherIds } } });
    const closed = await closeFirebaseDoors(
      teachers.map((teacher) => teacher.email),
    );

    await recordDeletion(actor.id, "PLATFORM_TEACHERS_DELETED", {
      accounts: teachers.length,
      rowsReleased: released,
      firebaseAccountsClosed: closed,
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
    const released = await releaseOwnedRows(ids, actor.id);
    await prisma.user.deleteMany({ where: { id: { in: ids } } });
    const closed = await closeFirebaseDoors(
      accounts.map((account) => account.email),
    );

    await recordDeletion(actor.id, "PLATFORM_ACCOUNTS_DELETED", {
      accounts: accounts.length,
      rowsReleased: released,
      firebaseAccountsClosed: closed,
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

    await prisma.course.deleteMany({});
    await recordDeletion(actor.id, "PLATFORM_CLASSES_DELETED", { classes: courses });
    revalidatePath("/platform");
    return { success: true, message: `Deleted ${courses} classes.` };
  });
}

/**
 * Deletes one school and everything inside it.
 *
 * A class belongs to a school and a cohort belongs to a school, and the
 * database refuses to drop a school that still has either, so they go first.
 */
async function deleteSchoolContents(schoolId: string): Promise<void> {
  await prisma.course.deleteMany({ where: { schoolId } });
  await prisma.cohort.updateMany({
    where: { schoolId },
    data: { homeroomCourseId: null },
  });
  await prisma.cohort.deleteMany({ where: { schoolId } });
  await prisma.school.delete({ where: { id: schoolId } });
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

    const members = await prisma.schoolMember.findMany({
      where: { schoolId },
      select: { userId: true },
    });
    await deleteSchoolContents(schoolId);
    await recordDeletion(actor.id, "PLATFORM_SCHOOL_DELETED", {
      school: school.name,
      schoolId: school.id,
      membersRemoved: members.length,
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

    for (const school of schools) {
      await deleteSchoolContents(school.id);
    }
    await recordDeletion(actor.id, "PLATFORM_SCHOOLS_DELETED", {
      schools: schools.length,
    });
    revalidatePath("/platform");
    return { success: true, message: `Deleted ${schools.length} schools.` };
  });
}
