import "server-only";

import { prisma } from "@/lib/prisma";
import {
  combinationCodeForStream,
  LEVELS,
  subjectsFor,
  type Level,
} from "@/lib/bridge/combinations";
import {
  buildReportCard,
  columnForCategory,
  gradeFor,
  isPublished,
  readReportCardSettings,
  readSchoolReportCardSettings,
  REPORT_COLUMNS,
  reportTeacherLabel,
  subjectAverage,
  type ReportCard,
  type ReportCardSettings,
  type ReportSubject,
  type CurriculumSubject,
} from "@/lib/school/report-card";

/**
 * The report card, read from the gradebook.
 *
 * A report card is a class seen from the student's side: one row per subject,
 * six assessment columns per row, the credits the subject carries and the
 * teacher who owns the class. The columns are the gradebook's categories, so
 * a mark entered in the gradebook appears on the printed sheet as soon as it
 * is saved.
 */

type SubjectReference = {
  /** The subjects the CLA Bridge treats as core for this student. */
  core: Set<string>;
  /** The credits each subject carries in the CLA Bridge. */
  credits: Map<string, number>;
  subjects: CurriculumSubject[];
  /**
   * Whether the school has a curriculum for this student's stream. A
   * configured curriculum with every subject disabled is still configured;
   * an unconfigured one is not, so a caller can leave a plain student's own
   * classes alone.
   */
  configured: boolean;
};

const EMPTY_REFERENCE: SubjectReference = {
  core: new Set(),
  credits: new Map(),
  subjects: [],
  configured: false,
};

/**
 * The shapes the Prisma client hands back.
 *
 * The client is reached through a lazy proxy, so the rows arrive untyped. Each
 * read below names the shape it expects instead of trusting the proxy.
 */
type StudentCourseRow = {
  course: {
    id: string;
    name: string;
    subject: string | null;
    kind: "SUBJECT" | "HOMEROOM" | "STREAM";
    combination: { name: string; shortName: string } | null;
    cohort: { label: string; grade: string } | null;
  } | null;
};

type RosterRow = {
  cohortId: string;
  user: {
    id: string;
    displayName: string | null;
    email: string;
    studentCode: string | null;
    nameAsImported: string | null;
    enrollments: Array<{
      course: { cohortId: string | null; combinationId: string | null };
    }>;
  };
};

type MembershipRow = { cohort: { id: string; schoolId: string } };

type TermRow = {
  id: string;
  name: string;
  academicYear: string;
  isActive: boolean;
};

/**
 * The bridge reference for a student: their combination decides which
 * subjects are core and how many credits each one carries.
 */
async function subjectReferenceFor(
  userId: string,
  cohort: { id: string; grade: string; schoolId: string } | null,
): Promise<SubjectReference> {
  if (cohort) {
    const streamCourses = (await prisma.enrollment.findMany({
      where: {
        userId,
        role: "STUDENT",
        active: true,
        course: { cohortId: cohort.id, kind: "STREAM", combinationId: { not: null } },
      },
      select: {
        course: {
          select: {
            id: true,
            name: true,
            subject: true,
            combinationId: true,
            combination: { select: { name: true } },
          },
        },
      },
    })) as Array<{ course: {
      id: string;
      name: string;
      subject: string | null;
      combinationId: string | null;
      combination: { name: string } | null;
    } }>;
    const stream = streamCourses.find((entry) =>
      entry.course &&
      entry.course.combination &&
      (entry.course.name === entry.course.combination.name || entry.course.subject === entry.course.combination.name),
    )?.course;
    const levelToken = cohort.grade.match(/S[456]/i)?.[0]?.toLowerCase() as Level | undefined;
    const level = levelToken && LEVELS[levelToken] ? levelToken : null;
    const code = stream && level ? combinationCodeForStream(stream.combination?.name ?? "", level) : null;
    const combination = level && code
      ? LEVELS[level].combos.find((entry) => entry.code === code)
      : null;
    if (stream && level && combination) {
      const school = await prisma.school.findUnique({
        where: { id: cohort.schoolId },
        select: { name: true, reportCardSettings: true },
      });
      const configured = readReportCardSettings(school?.reportCardSettings).curriculum[stream.combinationId ?? ""];
      const isCornerstone = Boolean(school?.name.toLocaleLowerCase("en").includes("cornerstone leadership academy"));
      const subjects = configured ?? (isCornerstone
        ? subjectsFor(level, combination).map((subject) => ({
            name: subject.name,
            kind: combination.cores.includes(subject.name) ? "CORE" as const : "SUBSIDIARY" as const,
            credits: subject.weight,
          }))
        : []);
      if (configured !== undefined || subjects.length > 0) {
        return {
          core: new Set(subjects.filter((subject) => subject.kind === "CORE").map((subject) => subject.name.toLocaleLowerCase("en"))),
          credits: new Map(subjects.map((subject) => [subject.name.toLocaleLowerCase("en"), subject.credits])),
          subjects,
          configured: true,
        };
      }
    }
    return EMPTY_REFERENCE;
  }

  const estimate = await prisma.bridgeEstimate.findFirst({
    where: { userId },
    orderBy: { updatedAt: "desc" },
    select: { level: true, combinationCode: true },
  });
  if (!estimate) return EMPTY_REFERENCE;

  const level = estimate.level.toLowerCase() as Level;
  const combos = LEVELS[level]?.combos ?? [];
  const combo = combos.find((entry) => entry.code === estimate.combinationCode);
  if (!combo) return EMPTY_REFERENCE;

  const credits = new Map<string, number>();
  const subjects = subjectsFor(level, combo).map((subject) => ({
    name: subject.name,
    kind: combo.cores.includes(subject.name) ? "CORE" as const : "SUBSIDIARY" as const,
    credits: subject.weight,
  }));
  for (const subject of subjects) {
    credits.set(subject.name.toLowerCase(), subject.credits);
  }
  return {
    core: new Set(combo.cores.map((name) => name.toLowerCase())),
    credits,
    subjects,
    configured: true,
  };
}

/**
 * The subject names the school admin has left enabled for a student.
 *
 * A student's classes are the subjects the admin set for their stream: the
 * roster-only stream class and any subject the admin removed or disabled must
 * not appear. Returns `null` when the student has no configured curriculum —
 * a plain enrolled student — so the caller keeps the classes they joined
 * instead of hiding everything; an empty set means the curriculum exists but
 * every subject is disabled.
 */
export async function enabledSubjectNamesFor(
  userId: string,
): Promise<Set<string> | null> {
  const member = await prisma.cohortMember.findFirst({
    where: { userId, status: "ACTIVE", cohort: { archivedAt: null } },
    select: { cohort: { select: { id: true, grade: true, schoolId: true } } },
    orderBy: { createdAt: "desc" },
  });
  if (!member) return null;

  const reference = await subjectReferenceFor(userId, member.cohort);
  if (!reference.configured) return null;
  return new Set(
    reference.subjects
      .filter((subject) => !subject.disabled)
      .map((subject) => subject.name.trim().toLocaleLowerCase("en")),
  );
}

/** The school a student's report card belongs to. */
export async function schoolIdForStudent(studentId: string): Promise<string | null> {
  const member = await prisma.cohortMember.findFirst({
    where: { userId: studentId, cohort: { archivedAt: null } },
    select: { cohort: { select: { schoolId: true } } },
    orderBy: { createdAt: "desc" },
  });
  if (member) return member.cohort.schoolId;

  const course = await prisma.course.findFirst({
    where: { enrollments: { some: { userId: studentId } }, schoolId: { not: null } },
    select: { schoolId: true },
  });
  return course?.schoolId ?? null;
}

type CourseMarks = {
  id: string;
  name: string;
  teacher: string;
  /** The student's points in each column. */
  columns: Record<string, number | null>;
  /** The class average points in each column. */
  classColumns: Record<string, number | null>;
};

/**
 * The marks of one student in one course, column by column.
 *
 * A column is a gradebook category: the points a student scored in that
 * category, scaled to the column's maximum. The class average is the mean of
 * what every student scored in the same category.
 */
async function courseMarksFor(
  courseId: string,
  studentId: string,
): Promise<CourseMarks | null> {
  const course = await prisma.course.findUnique({
    where: { id: courseId },
    select: {
      id: true,
      name: true,
      teacher: { select: { displayName: true, email: true, nameAsImported: true } },
      gradeCategories: {
        select: {
          id: true,
          name: true,
          items: {
            select: {
              id: true,
              maximum: true,
              scores: { select: { studentId: true, score: true } },
            },
          },
        },
      },
      enrollments: {
        where: { role: "TEACHER", active: true },
        take: 1,
        select: {
          user: { select: { displayName: true, email: true, nameAsImported: true } },
        },
      },
    },
  });
  if (!course) return null;

  const columns: Record<string, number | null> = {};
  const classColumns: Record<string, number | null> = {};

  for (const column of REPORT_COLUMNS) {
    columns[column.key] = null;
    classColumns[column.key] = null;
  }

  for (const category of course.gradeCategories) {
    const key = columnForCategory(category.name);
    if (!key) continue;
    const column = REPORT_COLUMNS.find((entry) => entry.key === key)!;

    let possible = 0;
    let earned = 0;
    const perStudent = new Map<string, { earned: number; possible: number }>();

    for (const item of category.items) {
      const maximum = Number(item.maximum);
      if (!Number.isFinite(maximum) || maximum <= 0) continue;
      for (const score of item.scores) {
        if (score.score === null) continue;
        const value = Number(score.score);
        if (!Number.isFinite(value)) continue;
        const bucket = perStudent.get(score.studentId) ?? { earned: 0, possible: 0 };
        bucket.earned += value;
        bucket.possible += maximum;
        perStudent.set(score.studentId, bucket);
      }
      possible += maximum;
    }

    const own = perStudent.get(studentId);
    if (own && own.possible > 0) {
      columns[key] = Math.round((own.earned / own.possible) * column.max);
    }

    const ratios = [...perStudent.values()]
      .filter((entry) => entry.possible > 0)
      .map((entry) => entry.earned / entry.possible);
    if (ratios.length > 0) {
      const mean = ratios.reduce((sum, value) => sum + value, 0) / ratios.length;
      classColumns[key] = Math.round(mean * column.max);
    }
    void possible;
  }

  return {
    id: course.id,
    name: course.name,
    teacher: reportTeacherLabel(
      course.teacher.displayName ||
        course.teacher.nameAsImported ||
        course.enrollments[0]?.user.displayName ||
        course.enrollments[0]?.user.nameAsImported,
    ),
    columns,
    classColumns,
  };
}

/** The settings of a school, with the school name as the default. */
export async function getReportCardSettings(schoolId: string) {
  const school = await prisma.school.findUnique({
    where: { id: schoolId },
    select: { name: true, reportCardSettings: true },
  });
  const settings = readSchoolReportCardSettings(
    school?.reportCardSettings,
    school?.name,
  );
  return withImages(settings, schoolId);
}

/**
 * The uploaded images, as links the application serves.
 *
 * The bucket is private, so the sheet points at the route that checks the
 * reader and hands back a signed link. A school that hosts its logos
 * elsewhere can still paste a URL.
 */
function withImages(
  settings: ReportCardSettings,
  schoolId: string,
): ReportCardSettings {
  const link = (key: string | null): string | null =>
    key
      ? `/api/admin/report-card/image?key=${encodeURIComponent(key)}&schoolId=${encodeURIComponent(schoolId)}`
      : null;
  return {
    ...settings,
    crestUrl: settings.crestUrl ?? link(settings.crestKey),
    emblemUrl: settings.emblemUrl ?? link(settings.emblemKey),
    stampUrl: settings.stampUrl ?? link(settings.stampKey),
  };
}

/** One student's report card for one term. */
export async function buildStudentReportCard(
  studentId: string,
  termId: string,
  options: { preview?: boolean } = {},
): Promise<ReportCard | null> {
  const term = await prisma.term.findUnique({
    where: { id: termId },
    select: {
      id: true,
      name: true,
      academicYear: true,
      startsOn: true,
      endsOn: true,
      schoolId: true,
    },
  });
  if (!term) return null;

  const student = await prisma.user.findUnique({
    where: { id: studentId },
    select: { id: true, displayName: true, email: true, studentCode: true, nameAsImported: true },
  });
  if (!student) return null;

  /**
   * The class the card belongs to. It is read before the courses because it
   * decides which of the student's courses count: a promoted student can still
   * hold an active enrollment in the class they left, and that subject must not
   * appear on the new card.
   */
  const cohort = await prisma.cohortMember.findFirst({
    where: {
      userId: studentId,
      status: "ACTIVE",
      cohort: {
        archivedAt: null,
        ...(term.schoolId ? { schoolId: term.schoolId } : {}),
      },
    },
    select: { cohort: { select: { id: true, label: true, grade: true, schoolId: true } } },
    orderBy: { createdAt: "desc" },
  });

  const enrollments = (await prisma.enrollment.findMany({
    where: {
      userId: studentId,
      role: "STUDENT",
      active: true,
      course: {
        archived: false,
        ...(term.schoolId ? { schoolId: term.schoolId } : {}),
        // A course with no cohort is a school-wide class and still counts.
        ...(cohort
          ? { OR: [{ cohortId: cohort.cohort.id }, { cohortId: null }] }
          : {}),
      },
    },
    select: {
      course: {
        select: {
          id: true,
          name: true,
          subject: true,
          kind: true,
          combination: { select: { name: true, shortName: true } },
          cohort: { select: { label: true, grade: true } },
        },
      },
    },
  })) as StudentCourseRow[];

  const schoolId = term.schoolId ?? (await schoolIdForStudent(studentId));
  const reference = await subjectReferenceFor(studentId, cohort?.cohort ?? null);
  const streamName = enrollments.find(({ course }) =>
    course?.kind === "STREAM" && course.combination &&
    (course.name === course.combination.name || course.subject === course.combination.name),
  )?.course?.combination?.name;

  /**
   * One row per subject. Two active classes with the same name (an old stream
   * and the new one) must not print the subject twice; the row with marks wins.
   */
  const byName = new Map<string, ReportSubject>();
  for (const enrollment of enrollments) {
    const course = enrollment.course;
    // A re-import can leave an enrollment pointing at a course that is being
    // replaced; a missing class must not take the whole card down.
    if (!course || course.kind !== "SUBJECT") continue;
    // Stream roster courses hold the stream's combination name rather than a
    // mark-bearing subject and must not become a report-card subject row.
    if (course.combination?.name === course.subject) continue;
    const classLabels = [
      course.cohort?.label,
      course.cohort?.grade,
      course.combination?.name,
    ]
      .filter((label): label is string => Boolean(label))
      .map((label) => label.trim().toLocaleLowerCase("en"));
    if (classLabels.includes((course.subject ?? course.name).trim().toLocaleLowerCase("en"))) continue;
    const courseId = course.id;
    const marks = await courseMarksFor(courseId, studentId);
    if (!marks) continue;

    const key = marks.name.trim().toLowerCase();
    const credits = reference.credits.get(key) ?? 1;
    const group = reference.core.has(key) ? "Core subjects" : "Subsidiary";
    const classAverage = subjectAverage(marks.classColumns);
    const next: ReportSubject = {
      name: marks.name,
      group,
      columns: marks.columns,
      credits,
      teacher: marks.teacher,
      classAverage,
    };

    const existing = byName.get(key);
    const existingHasMarks = existing
      ? (existing.average ?? subjectAverage(existing.columns)) !== null
      : false;
    const nextHasMarks =
      (next.average ?? subjectAverage(next.columns)) !== null;
    // A marked duplicate wins over an unmarked one. If both have marks, the
    // later enrollment is the most recently configured subject row.
    if (!existing || !existingHasMarks || nextHasMarks) {
      byName.set(key, next);
    }
  }
  for (const subject of reference.subjects) {
    const key = subject.name.trim().toLocaleLowerCase("en");
    if (byName.has(key)) continue;
    byName.set(key, {
      name: subject.name,
      group: subject.kind === "CORE" ? "Core subjects" : "Subsidiary",
      columns: Object.fromEntries(REPORT_COLUMNS.map((column) => [column.key, null])),
      credits: subject.credits,
      teacher: "",
      classAverage: null,
    });
  }
  const subjects = [...byName.values()];

  const settings = schoolId
    ? await getReportCardSettings(schoolId)
    : readReportCardSettings(null);

  const card = buildReportCard({
    settings,
    student: {
      name: student.displayName ?? student.nameAsImported ?? student.email,
      registrationNumber: student.studentCode ?? "—",
      className: [cohort?.cohort.label, streamName].filter(Boolean).join(" · ") || "—",
      year: `${term.academicYear} - ${term.name.toUpperCase()}`,
    },
    term: {
      name: term.name,
      academicYear: term.academicYear,
      label: `${term.academicYear} - ${term.name.toUpperCase()}`,
    },
    subjects,
    // The official card carries no notice. Only the CLA Bridge preview says
    // that it is a reference copy.
    showUnofficialWatermark: options.preview === true,
  });

  const ranked = await rankInClass(studentId, term.id, cohort?.cohort.id ?? null);
  return {
    ...card,
    totals: {
      ...card.totals,
      position: ranked.position,
    },
  };
}

/**
 * Where the student stands in the class.
 *
 * The position is a place in the student's own cohort, among the students who
 * have marks for the term. Ranking every active student in the database would
 * compare the student with classes they do not attend.
 *
 * Equal totals share a place and the next place skips (1, 2, 2, 4), which is
 * what a school prints.
 */
async function rankInClass(
  studentId: string,
  termId: string,
  cohortId: string | null,
): Promise<{ position: string | null }> {
  if (!cohortId) return { position: null };

  const members = (await prisma.cohortMember.findMany({
    where: { cohortId, status: "ACTIVE" },
    select: { userId: true },
  })) as Array<{ userId: string }>;
  const students = [...new Set(members.map((entry) => entry.userId))];
  if (students.length === 0) return { position: null };

  const scores = await prisma.gradeScore.findMany({
    where: {
      studentId: { in: students },
      gradeItem: { termId },
    },
    select: {
      studentId: true,
      score: true,
      gradeItem: { select: { maximum: true } },
    },
  });

  const totals = new Map<string, number>();
  for (const score of scores) {
    if (score.score === null) continue;
    const value = Number(score.score);
    const maximum = Number(score.gradeItem.maximum);
    if (!Number.isFinite(value) || !Number.isFinite(maximum) || maximum <= 0) continue;
    totals.set(
      score.studentId,
      (totals.get(score.studentId) ?? 0) + value / maximum,
    );
  }

  const own = totals.get(studentId);
  if (own === undefined) return { position: null };

  const better = [...totals.values()].filter((total) => total > own).length;
  return { position: `${better + 1}/${totals.size}` };
}

/** The students of a school, for printing a whole class at once. */
export async function listReportStudents(
  schoolId: string,
  options: { cohortId?: string; combinationId?: string } = {},
): Promise<
  Array<{
    id: string;
    name: string;
    code: string | null;
    /** The stream the student belongs to in their class, when they have one. */
    combinationId: string | null;
  }>
> {
  const members = (await prisma.cohortMember.findMany({
    where: {
      cohort: { schoolId, archivedAt: null },
      ...(options.cohortId ? { cohortId: options.cohortId } : {}),
    },
    select: {
      cohortId: true,
      user: {
        select: {
          id: true,
          displayName: true,
          email: true,
          studentCode: true,
          nameAsImported: true,
          enrollments: {
            where: {
              role: "STUDENT",
              active: true,
              course: { kind: "STREAM" },
            },
            select: {
              course: {
                select: { cohortId: true, combinationId: true },
              },
            },
          },
        },
      },
    },
    distinct: ["userId"],
    orderBy: { user: { displayName: "asc" } },
  })) as RosterRow[];

  return members
    .filter(
      (member) =>
        !options.combinationId ||
        member.user.enrollments.some(
          (enrollment) =>
            enrollment.course.cohortId === member.cohortId &&
            enrollment.course.combinationId === options.combinationId,
        ),
    )
    .map((member) => ({
      id: member.user.id,
      name:
        member.user.displayName ??
        member.user.nameAsImported ??
        member.user.email,
      code: member.user.studentCode,
      combinationId:
        member.user.enrollments.find(
          (enrollment) => enrollment.course.cohortId === member.cohortId,
        )?.course.combinationId ?? null,
    }));
}

/**
 * The report cards a student may open.
 *
 * A card is open only when the school published it for the student's cohort
 * and term. Everything else stays closed, so a student never sees a card the
 * school has not finished with.
 */
export async function listPublishedReportCards(
  studentId: string,
): Promise<Array<{ id: string; name: string; academicYear: string; isActive: boolean }>> {
  const memberships = (await prisma.cohortMember.findMany({
    where: { userId: studentId, status: "ACTIVE", cohort: { archivedAt: null } },
    select: { cohort: { select: { id: true, schoolId: true } } },
  })) as MembershipRow[];
  if (memberships.length === 0) return [];

  const schoolIds = [...new Set(memberships.map((entry) => entry.cohort.schoolId))];
  const schools = await prisma.school.findMany({
    where: { id: { in: schoolIds } },
    select: { id: true, reportCardSettings: true },
  });

  const open = new Map<string, string>();
  for (const school of schools) {
    const settings = readReportCardSettings(school.reportCardSettings);
    for (const entry of settings.published) {
      open.set(`${entry.cohortId}:${entry.termId}`, school.id);
    }
  }

  const cohortIds = memberships.map((entry) => entry.cohort.id);
  if (open.size === 0) return [];

  const terms = (await prisma.term.findMany({
    where: { id: { in: [...open.keys()].map((key) => key.split(":")[1]) } },
    orderBy: [{ startsOn: "desc" }],
    select: { id: true, name: true, academicYear: true, isActive: true },
  })) as TermRow[];

  return terms
    .filter((term) =>
      cohortIds.some((cohortId) => open.has(`${cohortId}:${term.id}`)),
    )
    .map((term) => ({
      id: term.id,
      name: term.name,
      academicYear: term.academicYear,
      isActive: term.isActive,
    }));
}

/** Whether one report card is open to its student. */
export async function reportCardIsPublished(
  studentId: string,
  termId: string,
): Promise<boolean> {
  const memberships = (await prisma.cohortMember.findMany({
    where: { userId: studentId, status: "ACTIVE", cohort: { archivedAt: null } },
    select: { cohort: { select: { id: true, schoolId: true } } },
  })) as MembershipRow[];
  if (memberships.length === 0) return false;

  const schoolIds = [...new Set(memberships.map((entry) => entry.cohort.schoolId))];
  const schools = (await prisma.school.findMany({
    where: { id: { in: schoolIds } },
    select: { id: true, reportCardSettings: true },
  })) as Array<{ id: string; reportCardSettings: unknown }>;

  return memberships.some((membership) => {
    const settings = readReportCardSettings(
      schools.find((school) => school.id === membership.cohort.schoolId)
        ?.reportCardSettings,
    );
    return isPublished(settings, membership.cohort.id, termId);
  });
}

/**
 * Whether a person may open a report card that the school has not published.
 *
 * The students see their card only once the school opens it. The teachers of
 * the school — and the platform superuser — may open any card, because they
 * are the ones entering the marks.
 */
export async function canViewUnpublishedReportCard(
  userId: string,
  termId: string,
): Promise<boolean> {
  const term = await prisma.term.findUnique({
    where: { id: termId },
    select: { schoolId: true },
  });
  if (!term?.schoolId) return false;

  const member = await prisma.schoolMember.findFirst({
    where: { userId, schoolId: term.schoolId, status: "ACTIVE" },
    select: { id: true },
  });
  if (member) return true;

  const teacher = await prisma.course.findFirst({
    where: { schoolId: term.schoolId, teacherId: userId, archived: false },
    select: { id: true },
  });
  return Boolean(teacher);
}

export { gradeFor };
