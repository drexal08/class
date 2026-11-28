import "server-only";

import type { Auth } from "firebase-admin/auth";

import { prisma } from "@/lib/prisma";
import { generateCourseCode, generateJoinCode } from "@/lib/sdms/codes";
import { defaultCohortPassword } from "@/lib/sdms/import-normalization";
import { importSheetStudents, inChunks } from "@/lib/sdms/import-students";
import type { ParsedCohortSheet, WorkbookIssue } from "@/lib/sdms/workbook-parser";

export type SheetImportInput = {
  schoolId: string;
  fileName: string;
  fileHash: string;
  /** The admin running the import; they become the homeroom teacher. */
  actorId: string;
  /** Set only when the admin explicitly asked for a new cohort password. */
  overridePassword: string | undefined;
  /** Null on deployments that use local development identities. */
  firebaseAuth: Auth | null;
  /** The domain student sign-in addresses are built from. */
  domain: string | undefined;
  /** Sheet names the admin confirmed hold the complete roster. */
  confirmedComplete: Set<string>;
  warnings: WorkbookIssue[];
};

export type SheetImportResult = {
  created: number;
  updated: number;
  skipped: number;
  /** Members marked as having left because the sheet is the complete roster. */
  absent: number;
  errors: string[];
};

type CohortRow = {
  id: string;
  label: string;
  passwordPolicy: string;
  passwordSeedYear: number;
};

type CourseRow = { id: string; code: string };

/**
 * Imports one workbook sheet: the cohort, its students, its join codes, its
 * homeroom class and the import snapshot the history shows.
 *
 * The sheet is idempotent — importing the same file twice updates the one
 * cohort rather than creating a second one.
 */
export async function importSheet(
  sheet: ParsedCohortSheet,
  input: SheetImportInput,
): Promise<SheetImportResult> {
  const {
    schoolId,
    fileName,
    fileHash,
    actorId,
    overridePassword,
    firebaseAuth,
    domain,
    confirmedComplete,
    warnings,
  } = input;

  const combination = await prisma.combination.upsert({
    where: {
      schoolId_name: { schoolId, name: sheet.combination },
    },
    create: {
      schoolId,
      name: sheet.combination,
      shortName: sheet.combination.slice(0, 20),
    },
    update: {},
  });
  await prisma.combinationAlias.upsert({
    where: {
      schoolId_normalizedAlias: {
        schoolId,
        normalizedAlias: sheet.normalizedCombination,
      },
    },
    create: {
      schoolId,
      combinationId: combination.id,
      alias: sheet.combination,
      normalizedAlias: sheet.normalizedCombination,
    },
    update: {},
  });

  const cohort = (await prisma.cohort.upsert({
    where: {
      schoolId_label_academicYear: {
        schoolId,
        label: sheet.label,
        academicYear: sheet.academicYear.startYear,
      },
    },
    create: {
      schoolId,
      combinationId: combination.id,
      label: sheet.label,
      grade: sheet.grade,
      academicYear: sheet.academicYear.startYear,
      passwordSeedYear: sheet.academicYear.startYear,
      passwordPolicy: overridePassword ? "CUSTOM" : "DEFAULT",
      passwordSetAt: new Date(),
      createdById: actorId,
      ownerId: actorId,
    },
    update: {
      combinationId: combination.id,
      grade: sheet.grade,
      // A routine re-import never changes the cohort password. Only an
      // explicit override moves the cohort to a custom password.
      passwordPolicy: overridePassword ? "CUSTOM" : undefined,
      passwordSetAt: overridePassword ? new Date() : undefined,
    },
    select: {
      id: true,
      label: true,
      passwordPolicy: true,
      passwordSeedYear: true,
    },
  })) as CohortRow;

  // One COHORT join code per cohort: a promoted or rotated cohort already
  // has one, and the database refuses a second.
  const cohortCode = (await prisma.joinCode.findFirst({
    where: { cohortId: cohort.id, kind: "COHORT" },
    select: { id: true },
  })) as { id: string } | null;
  if (!cohortCode) {
    await prisma.joinCode.create({
      data: {
        code: generateJoinCode("COHORT"),
        kind: "COHORT",
        schoolId,
        cohortId: cohort.id,
      },
    });
  }

  const cohortPassword =
    overridePassword ?? defaultCohortPassword(cohort.passwordSeedYear);

  const counters = await importSheetStudents(sheet.students, {
    schoolId,
    cohortId: cohort.id,
    cohortPassword,
    overridePassword,
    firebaseAuth,
    domain,
  });

  // Students who were on the roster but are absent from this workbook have
  // left the cohort. Their account and history are preserved, and they only
  // leave once the admin confirms the sheet is the full roster.
  const importedCodes = new Set(sheet.students.map((student) => student.code));
  const absentMembers = (await prisma.cohortMember.findMany({
    where: {
      cohortId: cohort.id,
      status: "ACTIVE",
      user: { studentCode: { notIn: Array.from(importedCodes) } },
    },
    select: { id: true },
  })) as Array<{ id: string }>;
  if (confirmedComplete.has(sheet.sheetName) && absentMembers.length > 0) {
    await prisma.cohortMember.updateMany({
      where: { id: { in: absentMembers.map((member) => member.id) } },
      data: { status: "LEFT" },
    });
  }

  // Every cohort gets a homeroom course so imported students land in a class
  // immediately instead of an empty dashboard.
  const existingHomeroom = (await prisma.course.findFirst({
    where: { cohortId: cohort.id, kind: "HOMEROOM" },
    select: { id: true, code: true },
  })) as CourseRow | null;
  const homeroom =
    existingHomeroom ??
    ((await prisma.course.create({
      data: {
        cohortId: cohort.id,
        schoolId,
        kind: "HOMEROOM",
        name: cohort.label,
        code: generateCourseCode("HOMEROOM"),
        teacherId: actorId,
      },
      select: { id: true, code: true },
    })) as CourseRow);

  // One COURSE join code per course, as the database requires.
  const courseCode = (await prisma.joinCode.findFirst({
    where: { courseId: homeroom.id, kind: "COURSE" },
    select: { id: true },
  })) as { id: string } | null;
  if (!courseCode) {
    await prisma.joinCode.create({
      data: {
        code: homeroom.code,
        kind: "COURSE",
        schoolId,
        courseId: homeroom.id,
      },
    });
  }

  // Promotion and cohort management use this direct relation to preserve the
  // homeroom teacher and copy its enrollments.
  await prisma.cohort.update({
    where: { id: cohort.id },
    data: { homeroomCourseId: homeroom.id },
  });

  const activeMembers = (await prisma.cohortMember.findMany({
    where: { cohortId: cohort.id, status: "ACTIVE" },
    select: { userId: true },
  })) as Array<{ userId: string }>;
  await inChunks(activeMembers, 10, async (member) => {
    await prisma.enrollment.upsert({
      where: {
        userId_courseId: { userId: member.userId, courseId: homeroom.id },
      },
      create: {
        userId: member.userId,
        courseId: homeroom.id,
        role: "STUDENT",
        active: true,
      },
      update: { active: true, leftAt: null },
    });
  });
  // A student who left the cohort keeps their history but loses access to
  // the class.
  const activeUserIds = activeMembers.map((member) => member.userId);
  await prisma.enrollment.updateMany({
    where: {
      courseId: homeroom.id,
      role: "STUDENT",
      ...(activeUserIds.length > 0 ? { userId: { notIn: activeUserIds } } : {}),
    },
    data: { active: false, leftAt: new Date() },
  });
  await prisma.enrollment.upsert({
    where: { userId_courseId: { userId: actorId, courseId: homeroom.id } },
    create: {
      userId: actorId,
      courseId: homeroom.id,
      role: "TEACHER",
      active: true,
    },
    update: { active: true, role: "TEACHER" },
  });

  // The same file imported twice updates the one snapshot rather than
  // stacking duplicate rows in the history.
  const snapshot = {
    importedById: actorId,
    rows: sheet.students.length,
    created: counters.created,
    updated: counters.updated,
    skipped: counters.skipped,
    warnings: warnings
      .filter((warning) => warning.sheetName === sheet.sheetName)
      .map((warning) => warning.message),
    roster: Array.from(importedCodes),
    errors: counters.errors,
    passwordPolicy: cohort.passwordPolicy,
  };
  await prisma.cohortImport.upsert({
    where: { cohortId_fileHash: { cohortId: cohort.id, fileHash } },
    create: {
      cohortId: cohort.id,
      schoolId,
      fileName,
      fileHash,
      ...snapshot,
    },
    update: snapshot,
  });

  return {
    created: counters.created,
    updated: counters.updated,
    skipped: counters.skipped,
    absent: absentMembers.length > 0 && confirmedComplete.has(sheet.sheetName)
      ? absentMembers.length
      : 0,
    errors: counters.errors,
  };
}
