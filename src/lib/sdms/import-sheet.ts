import "server-only";

import type { Auth } from "firebase-admin/auth";

import { prisma } from "@/lib/prisma";
import {
  combinationCodeForStream,
  LEVELS,
  subjectsFor,
  type Level,
} from "@/lib/bridge/combinations";
import { generateCourseCode, generateJoinCode } from "@/lib/sdms/codes";
import {
  defaultCohortPassword,
  normalizeAlias,
  normalizeGrade,
} from "@/lib/sdms/import-normalization";
import { importSheetStudents, inChunks } from "@/lib/sdms/import-students";
import { stageNameMatchedGoogleAccounts } from "@/lib/sdms/auto-merge";
import { isCohortOrStreamLabel, subjectStreamSection } from "@/lib/sdms/subject-groups";
import { readSchoolReportCardSettings, type CurriculumSubject } from "@/lib/school/report-card";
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
  /** The cohort the sheets were imported into. */
  cohortId: string;
  cohortLabel: string;
};

type CohortRow = {
  id: string;
  label: string;
  grade: string;
  passwordPolicy: string;
  passwordSeedYear: number;
};

type CourseRow = { id: string; code: string };

type StreamRow = { id: string; name: string; shortName: string };

type SubjectStreamGroup = { subject: string; streams: string[] };

function bridgeLevelForGrade(grade: string): Level | null {
  const normalized = grade.trim().toUpperCase();
  return normalized === "S4" || normalized === "S5" || normalized === "S6"
    ? normalized.toLowerCase() as Level
    : null;
}

/** Subjects become classes of their own, shared by the streams that take them. */
function subjectStreamGroups(
  sheets: ParsedCohortSheet[],
  grade: string,
  streams: Map<string, StreamRow>,
  curriculum: Record<string, CurriculumSubject[]>,
  allowBridgeDefaults: boolean,
): SubjectStreamGroup[] {
  const level = bridgeLevelForGrade(grade);
  if (!level) return [];

  const groups = new Map<string, { subject: string; streams: Set<string> }>();
  const streamNames = [...streams.values()].flatMap((stream) => [stream.name, stream.shortName]);
  for (const sheet of sheets) {
    const stream = streams.get(sheet.combination);
    const saved = stream ? curriculum[stream.id] : undefined;
    const code = combinationCodeForStream(sheet.combination, level);
    const combination = LEVELS[level].combos.find((item) => item.code === code);
    const subjects = saved ?? (allowBridgeDefaults && combination
      ? subjectsFor(level, combination).map((subject) => ({
          name: subject.name,
          kind: combination.cores.includes(subject.name) ? "CORE" as const : "SUBSIDIARY" as const,
          credits: subject.weight,
        }))
      : []);
    for (const subject of subjects) {
      if (isCohortOrStreamLabel(subject.name, grade, grade, streamNames)) continue;
      const key = normalizeAlias(subject.name);
      const group = groups.get(key) ?? {
        subject: subject.name,
        streams: new Set<string>(),
      };
      group.streams.add(sheet.combination);
      groups.set(key, group);
    }
  }
  return [...groups.values()].map((group) => ({
    subject: group.subject,
    streams: [...group.streams],
  }));
}

/**
 * Imports the sheets of one class: the cohort, its students, its join codes,
 * the class of the year group and the import snapshot the history shows.
 *
 * The cohort is the class as a whole — S4 — and each stream gets its own
 * roster course. At Cornerstone, subject courses then combine the streams
 * taking each subject, so Mathematics reaches MS1 and MS2 without reaching
 * A&H. Importing the same file twice updates the existing cohort and courses.
 */
export async function importCohort(
  sheets: ParsedCohortSheet[],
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

  const head = sheets[0];
  if (!head) {
    throw new Error("A class needs at least one sheet to import");
  }
  const cohortGrade = normalizeGrade(head.grade) ?? normalizeGrade(head.label) ?? head.grade;
  const cohortLabel = cohortGrade || head.label;
  const school = await prisma.school.findUnique({
    where: { id: schoolId },
    select: { name: true, reportCardSettings: true },
  });
  const isCornerstone = Boolean(
    school?.name.toLocaleLowerCase("en").includes("cornerstone leadership academy"),
  );
  const curriculum = readSchoolReportCardSettings(school?.reportCardSettings, school?.name).curriculum;
  const hasSchoolCurriculum = Object.keys(curriculum).length > 0;

  // The streams of the class. They are the school's own streams: the import
  // matches the workbook's name to the one the school already uses, and
  // creates it the first time it sees it.
  const streams = new Map<string, StreamRow>();
  for (const sheet of sheets) {
    if (streams.has(sheet.combination)) continue;
    const combination = (await prisma.combination.upsert({
      where: {
        schoolId_name: { schoolId, name: sheet.combination },
      },
      create: {
        schoolId,
        name: sheet.combination,
        shortName: sheet.combination.slice(0, 20),
      },
      update: {},
      select: { id: true, name: true, shortName: true },
    })) as StreamRow;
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
    streams.set(sheet.combination, combination);
  }

  const headStream = streams.get(head.combination);
  if (!headStream) {
    throw new Error("The class has no stream to import");
  }

  const cohort = (await prisma.cohort.upsert({
    where: {
      schoolId_label_academicYear: {
        schoolId,
        label: cohortLabel,
        academicYear: head.academicYear.startYear,
      },
    },
    create: {
      schoolId,
      combinationId: headStream.id,
      label: cohortLabel,
      grade: cohortGrade,
      academicYear: head.academicYear.startYear,
      passwordSeedYear: head.academicYear.startYear,
      passwordPolicy: overridePassword ? "CUSTOM" : "DEFAULT",
      passwordSetAt: new Date(),
      createdById: actorId,
      ownerId: actorId,
    },
    update: {
      grade: head.grade,
      // A routine re-import never changes the cohort password. Only an
      // explicit override moves the cohort to a custom password.
      passwordPolicy: overridePassword ? "CUSTOM" : undefined,
      passwordSetAt: overridePassword ? new Date() : undefined,
    },
    select: {
      id: true,
      label: true,
      grade: true,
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

  // Every student of the class, whatever stream they are in.
  const classCodes = new Set(
    sheets.flatMap((sheet) => sheet.students.map((student) => student.code)),
  );
  const studentIdsByStream = new Map<string, Set<string>>();

  let created = 0;
  let updated = 0;
  let skipped = 0;
  let absent = 0;
  const errors: string[] = [];

  for (const sheet of sheets) {
    const stream = streams.get(sheet.combination);
    if (!stream) continue;

    // The class of the stream. It lives inside the cohort, so the teacher
    // finds MS1 under S4 rather than as a class of its own.
    const existingClass = (await prisma.course.findFirst({
      where: { cohortId: cohort.id, combinationId: stream.id, kind: "STREAM" },
      select: { id: true, code: true },
    })) as CourseRow | null;
    const streamClass =
      existingClass ??
      ((await prisma.course.create({
        data: {
          cohortId: cohort.id,
          schoolId,
          combinationId: stream.id,
          kind: "STREAM",
          name: stream.name,
          subject: null,
          code: generateCourseCode("STREAM"),
          teacherId: actorId,
        },
        select: { id: true, code: true },
      })) as CourseRow);

    // One COURSE join code per course, as the database requires.
    const courseCode = (await prisma.joinCode.findFirst({
      where: { courseId: streamClass.id, kind: "COURSE" },
      select: { id: true },
    })) as { id: string } | null;
    if (!courseCode) {
      await prisma.joinCode.create({
        data: {
          code: streamClass.code,
          kind: "COURSE",
          schoolId,
          courseId: streamClass.id,
        },
      });
    }

    // The students who were in this stream's class. A student who has moved
    // to another stream is still in the class, so they are only moved out of
    // this one.
    const previous = (await prisma.enrollment.findMany({
      where: { courseId: streamClass.id, role: "STUDENT", active: true },
      select: {
        userId: true,
        user: { select: { studentCode: true } },
      },
    })) as Array<{
      userId: string;
      user: { studentCode: string | null };
    }>;
    const sheetCodes = new Set(sheet.students.map((student) => student.code));
    const missing = previous.filter(
      (row) =>
        !row.user.studentCode || !sheetCodes.has(row.user.studentCode),
    );

    if (missing.length > 0) {
      // A student who is on another sheet of the same class has changed
      // stream; only a student who is on none of them has left the class.
      const leftTheClass = missing.filter(
        (row) => !row.user.studentCode || !classCodes.has(row.user.studentCode),
      );
      const rosterIsComplete = confirmedComplete.has(sheet.sheetName);
      if (rosterIsComplete && leftTheClass.length > 0) {
        await prisma.cohortMember.updateMany({
          where: {
            cohortId: cohort.id,
            userId: { in: leftTheClass.map((row) => row.userId) },
            status: "ACTIVE",
          },
          data: { status: "LEFT" },
        });
        absent += leftTheClass.length;
      }
      // The students who moved stream keep their place in the class.
      await prisma.enrollment.updateMany({
        where: {
          courseId: streamClass.id,
          role: "STUDENT",
          userId: { in: missing.map((row) => row.userId) },
        },
        data: { active: false, leftAt: new Date() },
      });
    }

    const counters = await importSheetStudents(sheet.students, {
      schoolId,
      cohortId: cohort.id,
      cohortPassword,
      overridePassword,
      firebaseAuth,
      domain,
    });
    created += counters.created;
    updated += counters.updated;
    skipped += counters.skipped;
    errors.push(...counters.errors);

    studentIdsByStream.set(
      sheet.combination,
      new Set(counters.userIds),
    );

    // The students of the sheet sit in their stream's class.
    await inChunks(counters.userIds, 10, async (userId) => {
      await prisma.enrollment.upsert({
        where: { userId_courseId: { userId, courseId: streamClass.id } },
        create: {
          userId,
          courseId: streamClass.id,
          role: "STUDENT",
          active: true,
        },
        update: { active: true, leftAt: null },
      });
    });
  }

  const streamLabels = [...streams.values()].flatMap((stream) => [stream.name, stream.shortName]);
  const legacyNonSubjectCourses = (await prisma.course.findMany({
    where: { cohortId: cohort.id, kind: "SUBJECT", archived: false },
    select: { id: true, subject: true },
  })) as Array<{ id: string; subject: string | null }>;
  const invalidSubjectCourseIds = legacyNonSubjectCourses
    .filter((course) => course.subject && isCohortOrStreamLabel(
      course.subject,
      cohort.grade,
      cohort.label,
      streamLabels,
    ))
    .map((course) => course.id);
  if (invalidSubjectCourseIds.length > 0) {
    await prisma.course.updateMany({
      where: { id: { in: invalidSubjectCourseIds } },
      data: { archived: true },
    });
    await prisma.enrollment.updateMany({
      where: { courseId: { in: invalidSubjectCourseIds }, active: true },
      data: { active: false, leftAt: new Date() },
    });
  }

  if (isCornerstone || hasSchoolCurriculum) {
    const subjectGroups = subjectStreamGroups(sheets, cohort.grade, streams, curriculum, isCornerstone);
    for (const group of subjectGroups) {
      const streamRows = group.streams
        .map((name) => streams.get(name))
        .filter((stream): stream is StreamRow => Boolean(stream));
      if (streamRows.length === 0) continue;

      const existing = (await prisma.course.findFirst({
        where: { cohortId: cohort.id, subject: group.subject, kind: "SUBJECT" },
        select: { id: true, code: true },
      })) as CourseRow | null;
      const singleStreamId = streamRows.length === 1 ? streamRows[0]?.id : null;
      const section = subjectStreamSection(group.streams, streams.keys());
      const course = existing
        ? ((await prisma.course.update({
            where: { id: existing.id },
            data: {
              name: group.subject,
              combinationId: singleStreamId,
              section,
            },
            select: { id: true, code: true },
          })) as CourseRow)
        : ((await prisma.course.create({
            data: {
              cohortId: cohort.id,
              schoolId,
              combinationId: singleStreamId,
              kind: "SUBJECT",
              name: group.subject,
              subject: group.subject,
              section,
              code: generateCourseCode("SUBJECT"),
              teacherId: actorId,
            },
            select: { id: true, code: true },
          })) as CourseRow);

      const codeRow = (await prisma.joinCode.findFirst({
        where: { courseId: course.id, kind: "COURSE" },
        select: { id: true },
      })) as { id: string } | null;
      if (!codeRow) {
        await prisma.joinCode.create({
          data: {
            code: course.code,
            kind: "COURSE",
            schoolId,
            courseId: course.id,
          },
        });
      }

      const eligibleStreams = new Set(group.streams);
      const eligibleStudentIds = new Set(
        [...studentIdsByStream.entries()]
          .filter(([stream]) => eligibleStreams.has(stream))
          .flatMap(([, ids]) => [...ids]),
      );
      await inChunks([...eligibleStudentIds], 10, async (userId) => {
        await prisma.enrollment.upsert({
          where: { userId_courseId: { userId, courseId: course.id } },
          create: { userId, courseId: course.id, role: "STUDENT", active: true },
          update: { active: true, leftAt: null },
        });
      });

      const currentEnrollments = (await prisma.enrollment.findMany({
        where: { courseId: course.id, role: "STUDENT", active: true },
        select: { userId: true, user: { select: { studentCode: true } } },
      })) as Array<{ userId: string; user: { studentCode: string | null } }>;
      const movedOut = currentEnrollments
        .filter(
          (entry) =>
            !eligibleStudentIds.has(entry.userId) &&
            Boolean(entry.user.studentCode && classCodes.has(entry.user.studentCode)),
        )
        .map((entry) => entry.userId);
      if (movedOut.length > 0) {
        await prisma.enrollment.updateMany({
          where: { courseId: course.id, userId: { in: movedOut } },
          data: { active: false, leftAt: new Date() },
        });
      }

      await prisma.enrollment.upsert({
        where: { userId_courseId: { userId: actorId, courseId: course.id } },
        create: { userId: actorId, courseId: course.id, role: "TEACHER", active: true },
        update: { active: true, role: "TEACHER" },
      });

      const assignedTeachers = (await prisma.schoolMember.findMany({
        where: {
          schoolId,
          status: "ACTIVE",
          role: "TEACHER",
          assignedSubjects: { has: group.subject },
        },
        orderBy: [{ decidedAt: "desc" }, { requestedAt: "asc" }],
        select: { userId: true },
      })) as Array<{ userId: string }>;
      if (assignedTeachers[0]) {
        await prisma.course.update({
          where: { id: course.id },
          data: { teacherId: assignedTeachers[0].userId },
        });
      }
      await inChunks(assignedTeachers, 10, async (teacher) => {
        await prisma.enrollment.upsert({
          where: { userId_courseId: { userId: teacher.userId, courseId: course.id } },
          create: { userId: teacher.userId, courseId: course.id, role: "TEACHER", active: true },
          update: { role: "TEACHER", active: true, leftAt: null },
        });
      });
    }
  }

  // Every cohort gets a homeroom class so imported students land in a class
  // immediately instead of an empty dashboard. This is the class of the year
  // group; the streams are the classes inside it.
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
  const homeroomCode = (await prisma.joinCode.findFirst({
    where: { courseId: homeroom.id, kind: "COURSE" },
    select: { id: true },
  })) as { id: string } | null;
  if (!homeroomCode) {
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

  // A Google student account created before this roster can be linked to the
  // SDMS-code account later, on the student's next sign-in. Only unique
  // multi-part name matches are staged.
  await stageNameMatchedGoogleAccounts(schoolId);

  // The same file imported twice updates the one snapshot rather than
  // stacking duplicate rows in the history.
  const snapshot = {
    importedById: actorId,
    rows: sheets.reduce((sum, sheet) => sum + sheet.students.length, 0),
    created,
    updated,
    skipped,
    warnings: warnings
      .filter((warning) =>
        sheets.some((sheet) => sheet.sheetName === warning.sheetName),
      )
      .map((warning) => warning.message),
    roster: Array.from(classCodes),
    streamRoster: sheets.map((sheet) => ({
      combination: sheet.combination,
      studentCodes: sheet.students.map((student) => student.code),
    })),
    errors,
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
    created,
    updated,
    skipped,
    absent,
    errors,
    cohortId: cohort.id,
    cohortLabel: cohort.label,
  };
}
