import "server-only";

import { prisma } from "@/lib/prisma";
import {
  accountPlacement,
  type PlacementCohort,
  unplacedAccounts,
} from "@/lib/platform/roster";
import { requireSuperuser } from "@/lib/sdms/access";
import type {
  PlatformAuditRow,
  PlatformCounts,
  PlatformImportRow,
  PlatformSchoolRow,
  PlatformTeacherRow,
  PlatformUserRow,
} from "@/lib/data/platform-types";

export type {
  PlatformAuditRow,
  PlatformCounts,
  PlatformImportRow,
  PlatformSchoolRow,
  PlatformTeacherRow,
  PlatformUserRow,
};

type SchoolListRow = {
  id: string;
  name: string;
  slug: string;
  _count: { members: number; cohorts: number; courses: number };
  cohorts: Array<{ members: Array<{ userId: string }> }>;
};

type TeacherListRow = {
  id: string;
  displayName: string | null;
  email: string;
  _count: { createdCourses: number; schoolMemberships: number };
};

/**
 * Where the students actually are.
 *
 * A student belongs to a school through a cohort, so "in a cohort" is what
 * places them. Counting memberships rather than accounts is what makes the
 * number match the people: one student in two cohorts is two cohort
 * memberships but one account.
 */
async function countStudentPlacement(): Promise<{
  placed: number;
  unplaced: number;
}> {
  const placement = await prisma.user.findMany({
    where: { role: "STUDENT", archivedAt: null },
    select: {
      cohortMemberships: {
        where: { status: "ACTIVE" },
        select: { cohortId: true },
      },
      schoolMemberships: {
        where: { status: "ACTIVE" },
        select: { schoolId: true },
      },
    },
  });

  const accounts = (placement as Array<{
    cohortMemberships: Array<{ cohortId: string }>;
    schoolMemberships: Array<{ schoolId: string }>;
  }>).map((student) => ({
    id: "",
    email: "",
    displayName: null,
    role: "STUDENT",
    schools: student.schoolMemberships.map((membership) => membership.schoolId),
    cohorts: student.cohortMemberships.map((membership) => membership.cohortId),
  }));

  const unplaced = unplacedAccounts(accounts).length;
  const placed = accounts.length - unplaced;
  return { placed, unplaced };
}

/**
 * The schools, with the people and classes each one holds.
 *
 * A school counts its students through their cohorts, not through staff
 * memberships: students belong to a school by being in one of its cohorts.
 */
function buildSchoolRows(schoolList: SchoolListRow[]): PlatformSchoolRow[] {
  return schoolList.map((school) => {
    const students = new Set(
      school.cohorts.flatMap((cohort) =>
        cohort.members.map((member) => member.userId),
      ),
    ).size;
    return {
      id: school.id,
      name: school.name,
      slug: school.slug,
      teachers: school._count.members,
      students,
      classes: school._count.courses,
      cohorts: school._count.cohorts,
    };
  });
}

/** The teachers, with the classes they own and the schools they are on. */
async function listTeacherRows(): Promise<PlatformTeacherRow[]> {
  const teacherList = (await prisma.user.findMany({
    where: { role: "TEACHER", platformRole: { not: "SUPERUSER" } },
    orderBy: { displayName: "asc" },
    select: {
      id: true,
      displayName: true,
      email: true,
      _count: { select: { createdCourses: true, schoolMemberships: true } },
    },
  })) as TeacherListRow[];

  return teacherList.map((teacher) => ({
    id: teacher.id,
    name: teacher.displayName?.trim() || teacher.email,
    email: teacher.email,
    classes: teacher._count.createdCourses,
    schools: teacher._count.schoolMemberships,
  }));
}

/**
 * What the platform console's data panel counts.
 *
 * The superuser is the only person who may ask this, and the numbers are
 * here so a deletion can be sized before it is confirmed.
 */
export async function getPlatformCounts(): Promise<PlatformCounts> {
  await requireSuperuser();

  const [
    accounts,
    students,
    teachers,
    classes,
    schools,
    cohorts,
    schoolList,
    placement,
    teacherRows,
  ] = await Promise.all([
    prisma.user.count(),
    prisma.user.count({ where: { role: "STUDENT" } }),
    prisma.user.count({
      where: { role: "TEACHER", platformRole: { not: "SUPERUSER" } },
    }),
    prisma.course.count(),
    prisma.school.count(),
    prisma.cohort.count(),
    prisma.school.findMany({
      orderBy: { name: "asc" },
      select: {
        id: true,
        name: true,
        slug: true,
        _count: {
          select: { members: true, cohorts: true, courses: true },
        },
        cohorts: {
          where: { members: { some: {} } },
          select: { members: { where: { status: "ACTIVE" }, select: { userId: true } } },
        },
      },
    }),
    countStudentPlacement(),
    listTeacherRows(),
  ]);

  return {
    accounts,
    students,
    teachers,
    classes,
    schools,
    cohorts,
    unplacedStudents: placement.unplaced,
    placedStudents: placement.placed,
    schoolRows: buildSchoolRows(schoolList as SchoolListRow[]),
    teacherRows,
  };
}

type UserListRow = {
  id: string;
  email: string;
  displayName: string | null;
  role: string;
  platformRole: string;
  studentCode: string | null;
  authKind: string;
  contactEmail: string | null;
  createdAt: Date;
  identities: Array<{ provider: string; providerUid: string; email: string | null }>;
  schoolMemberships: Array<{ school: { name: string }; status: string }>;
  cohortMemberships: Array<{ cohort: { label: string }; status: string }>;
  _count: {
    enrollments: number;
    submissions: number;
    attendanceRecords: number;
    gradeScores: number;
    createdCourses: number;
  };
};

type ImportListRow = {
  id: string;
  fileName: string;
  rows: number;
  created: number;
  updated: number;
  skipped: number;
  errors: unknown;
  passwordPolicy: string;
  importedById: string | null;
  createdAt: Date;
  school: { name: string };
  cohort: { label: string };
};

type AuditListRow = {
  id: string;
  action: string;
  targetType: string;
  targetId: string | null;
  actorId: string | null;
  createdAt: Date;
  school: { name: string } | null;
};

type NameRow = { id: string; displayName: string | null; email: string };

/**
 * Every account on the platform, with the context needed to spot duplicates.
 *
 * The account merge screen needs more than a list of names: it has to show
 * which schools and cohorts an account belongs to and how much work sits
 * behind it, so the superuser can tell two genuinely different people from
 * one person with two accounts before anything is moved.
 */
export async function listPlatformUsers(): Promise<PlatformUserRow[]> {
  await requireSuperuser();

  const users = (await prisma.user.findMany({
    where: { archivedAt: null },
    orderBy: [{ role: "asc" }, { displayName: "asc" }, { email: "asc" }],
    select: {
      id: true,
      email: true,
      displayName: true,
      role: true,
      platformRole: true,
      studentCode: true,
      authKind: true,
      contactEmail: true,
      createdAt: true,
      identities: {
        select: { provider: true, providerUid: true, email: true },
      },
      schoolMemberships: {
        select: { school: { select: { name: true } }, status: true },
      },
      cohortMemberships: {
        select: { cohort: { select: { label: true } }, status: true },
      },
      _count: {
        select: {
          enrollments: true,
          submissions: true,
          attendanceRecords: true,
          gradeScores: true,
          createdCourses: true,
        },
      },
    },
  })) as UserListRow[];

  return users.map((user) => {
    const schools = user.schoolMemberships
      .filter((membership) => membership.status === "ACTIVE")
      .map((membership) => membership.school.name);
    const cohorts = user.cohortMemberships
      .filter((membership) => membership.status === "ACTIVE")
      .map((membership) => membership.cohort.label);
    return {
      id: user.id,
      email: user.email,
      displayName: user.displayName,
      role: user.role,
      platformRole: user.platformRole,
      studentCode: user.studentCode,
      authKind: user.authKind,
      createdAt: user.createdAt.toISOString(),
      identities: user.identities.map(
        (identity) =>
          identity.email ?? `${identity.provider}:${identity.providerUid}`,
      ),
      identityEmails: user.identities
        .map((identity) => identity.email)
        .filter((email): email is string => Boolean(email)),
      contactEmail: user.contactEmail,
      schools,
      cohorts,
      placement: accountPlacement({
        id: user.id,
        email: user.email,
        displayName: user.displayName,
        role: user.role,
        schools,
        cohorts,
      }),
      enrollments: user._count.enrollments,
      submissions: user._count.submissions,
      attendanceRecords: user._count.attendanceRecords,
      gradeScores: user._count.gradeScores,
      ownedCourses: user._count.createdCourses,
    };
  });
}

/**
 * The cohorts on the platform.
 *
 * A cohort is a group of people in one year of school. It is not an account
 * and it is not a class: a class is one subject taught to one stream. The
 * console lists them separately so their headcount is never mistaken for a
 * number of people on the platform.
 */
export async function listPlatformCohorts(): Promise<PlacementCohort[]> {
  await requireSuperuser();

  const cohorts = (await prisma.cohort.findMany({
    where: { archivedAt: null },
    orderBy: [{ grade: "asc" }, { label: "asc" }],
    select: {
      id: true,
      label: true,
      grade: true,
      archivedAt: true,
      school: { select: { name: true } },
      _count: {
        select: {
          members: { where: { status: "ACTIVE", user: { role: "STUDENT" } } },
        },
      },
    },
  })) as Array<{
    id: string;
    label: string;
    grade: string;
    archivedAt: Date | null;
    school: { name: string };
    _count: { members: number };
  }>;

  return cohorts.map((cohort) => ({
    id: cohort.id,
    label: cohort.label,
    grade: cohort.grade,
    school: cohort.school.name,
    members: cohort._count.members,
  }));
}

/** The committed workbook imports, newest first, across every cohort. */
export async function listPlatformImports(
  take = 100,
): Promise<PlatformImportRow[]> {
  await requireSuperuser();

  const imports = (await prisma.cohortImport.findMany({
    orderBy: { createdAt: "desc" },
    take,
    select: {
      id: true,
      fileName: true,
      rows: true,
      created: true,
      updated: true,
      skipped: true,
      errors: true,
      passwordPolicy: true,
      importedById: true,
      createdAt: true,
      school: { select: { name: true } },
      cohort: { select: { label: true } },
    },
  })) as ImportListRow[];

  // The importer is recorded by id only, so the names are resolved in one go.
  const importerIds = Array.from(
    new Set(imports.map((entry) => entry.importedById).filter(Boolean)),
  ) as string[];
  const importers = (await prisma.user.findMany({
    where: { id: { in: importerIds } },
    select: { id: true, displayName: true, email: true },
  })) as NameRow[];
  const importerNames = new Map(
    importers.map((importer) => [
      importer.id,
      importer.displayName?.trim() || importer.email,
    ]),
  );

  return imports.map((entry) => ({
    id: entry.id,
    fileName: entry.fileName,
    school: entry.school.name,
    cohort: entry.cohort.label,
    rows: entry.rows,
    created: entry.created,
    updated: entry.updated,
    skipped: entry.skipped,
    errorCount: Array.isArray(entry.errors) ? entry.errors.length : 0,
    passwordPolicy: entry.passwordPolicy,
    importedBy: entry.importedById
      ? (importerNames.get(entry.importedById) ?? null)
      : null,
    createdAt: entry.createdAt.toISOString(),
  }));
}

/** The platform audit trail, newest first. */
export async function listPlatformAuditEvents(
  take = 150,
): Promise<PlatformAuditRow[]> {
  await requireSuperuser();

  const events = (await prisma.auditEvent.findMany({
    orderBy: { createdAt: "desc" },
    take,
    select: {
      id: true,
      action: true,
      targetType: true,
      targetId: true,
      actorId: true,
      createdAt: true,
      school: { select: { name: true } },
    },
  })) as AuditListRow[];

  const actorIds = Array.from(
    new Set(events.map((event) => event.actorId).filter(Boolean)),
  ) as string[];
  const actors = (await prisma.user.findMany({
    where: { id: { in: actorIds } },
    select: { id: true, displayName: true, email: true },
  })) as NameRow[];
  const actorNames = new Map(
    actors.map((actor) => [
      actor.id,
      actor.displayName?.trim() || actor.email,
    ]),
  );

  return events.map((event) => ({
    id: event.id,
    action: event.action,
    targetType: event.targetType,
    targetId: event.targetId,
    actor: event.actorId ? (actorNames.get(event.actorId) ?? null) : null,
    school: event.school?.name ?? null,
    createdAt: event.createdAt.toISOString(),
  }));
}
