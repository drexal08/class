import "server-only";

import { requireAdmin, requireUser } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import type { PlatformSchoolView } from "@/lib/data/platform-types";
import { normalizeAlias } from "@/lib/sdms/import-normalization";
import {
  requireSchoolAdmin,
  requireSuperuser,
} from "@/lib/sdms/access";

/**
 * The schools the caller belongs to.
 *
 * Every membership counts, not only the admin ones: a teacher who is not an
 * admin is still a member of a school, and telling them otherwise is how
 * people end up thinking their access was taken away.
 */
export async function listTeacherSchools() {
  const user = await requireUser();
  return prisma.schoolMember.findMany({
    where: { userId: user.id, status: "ACTIVE", school: { disabledAt: null } },
    orderBy: { school: { name: "asc" } },
    select: {
      role: true,
      school: { select: { id: true, name: true, isLegacy: true } },
    },
  });
}

/** The schools the caller administers. */
export async function listAdminSchools() {
  const user = await requireUser();
  return prisma.schoolMember.findMany({
    where: {
      userId: user.id,
      status: "ACTIVE",
      role: "ADMIN",
      school: { disabledAt: null },
    },
    orderBy: { school: { name: "asc" } },
    select: { school: { select: { id: true, name: true, isLegacy: true } } },
  });
}

/** Platform structure and counts only; no student rows are returned. */
export async function listPlatformSchools(): Promise<PlatformSchoolView[]> {
  await requireSuperuser();
  const schools = (await prisma.school.findMany({
    orderBy: [{ isLegacy: "asc" }, { createdAt: "desc" }],
    select: {
      id: true,
      name: true,
      slug: true,
      disabledAt: true,
      isLegacy: true,
      joinCodes: {
        where: { kind: "SCHOOL" },
        select: { code: true },
        take: 1,
      },
      members: {
        where: { role: "ADMIN", status: "ACTIVE" },
        select: { user: { select: { displayName: true, email: true } } },
      },
      cohorts: {
        select: {
          _count: {
            select: {
              members: { where: { status: "ACTIVE", user: { role: "STUDENT" } } },
            },
          },
        },
      },
      _count: {
        select: {
          members: { where: { status: "ACTIVE" } },
          cohorts: true,
          courses: true,
        },
      },
    },
  })) as Array<{
    id: string;
    name: string;
    slug: string;
    disabledAt: Date | null;
    isLegacy: boolean;
    joinCodes: Array<{ code: string }>;
    members: Array<{ user: { displayName: string | null; email: string } }>;
    cohorts: Array<{ _count: { members: number } }>;
    _count: { members: number; cohorts: number; courses: number };
  }>;

  return schools.map((school) => ({
    id: school.id,
    name: school.name,
    slug: school.slug,
    code: school.joinCodes[0]?.code ?? null,
    admins: school.members.map((member) => member.user.displayName ?? member.user.email),
    teacherCount: school._count.members,
    cohortCount: school._count.cohorts,
    courseCount: school._count.courses,
    studentCount: school.cohorts.reduce(
      (total, cohort) => total + cohort._count.members,
      0,
    ),
    disabled: school.disabledAt !== null,
    isLegacy: school.isLegacy,
  }));
}

export async function getSchoolAdminOverview(schoolId: string) {
  await requireSchoolAdmin(schoolId);
  const school = await prisma.school.findUnique({
    where: { id: schoolId },
    select: {
      id: true,
      name: true,
      slug: true,
      isLegacy: true,
      requiresApproval: true,
      joinCodes: { where: { kind: "SCHOOL" }, select: { code: true }, take: 1 },
      members: {
        orderBy: [{ status: "asc" }, { requestedAt: "asc" }],
        select: {
          id: true,
          role: true,
          status: true,
          assignedSubjects: true,
          requestedAt: true,
          user: {
            select: { id: true, displayName: true, email: true, avatarUrl: true },
          },
        },
      },
      cohorts: {
        where: { archivedAt: null },
        orderBy: [{ combination: { stream: "asc" } }, { label: "asc" }],
        select: {
          id: true,
          label: true,
          grade: true,
          academicYear: true,
          combination: {
            select: { id: true, name: true, shortName: true, stream: true },
          },
          joinCodes: {
            where: { kind: "COHORT" },
            select: { code: true },
            take: 1,
          },
          _count: { select: { members: true, courses: true } },
        },
      },
      combinations: {
        orderBy: [{ stream: "asc" }, { name: "asc" }],
        select: { id: true, name: true, shortName: true, stream: true },
      },
    },
  });
  if (!school) return null;
  type CohortOverview = {
    id: string;
    label: string;
    grade: string;
    academicYear: number;
    combination: { id: string; name: string; shortName: string; stream: string | null };
    joinCodes: Array<{ code: string }>;
    _count: { members: number; courses: number };
  };
  const cohortList = school.cohorts as CohortOverview[];
  const [courseSubjectsResult, cohortStreamCoursesResult] = await Promise.all([prisma.course.findMany({
    where: { schoolId, archived: false, kind: "SUBJECT", subject: { not: null } },
    select: { subject: true, combination: { select: { name: true } } },
    distinct: ["subject"],
    orderBy: { subject: "asc" },
  }), prisma.course.findMany({
    where: {
      cohortId: { in: cohortList.map((cohort) => cohort.id) },
      archived: false,
      kind: "STREAM",
      combinationId: { not: null },
    },
    select: {
      cohortId: true,
      combination: { select: { id: true, name: true, shortName: true, stream: true } },
    },
    distinct: ["cohortId", "combinationId"],
    orderBy: [{ combination: { stream: "asc" } }, { combination: { name: "asc" } }],
  })]);
  const courseSubjects = courseSubjectsResult as Array<{ subject: string | null; combination: { name: string } | null }>;
  const cohortStreamCourses = cohortStreamCoursesResult as Array<{
    cohortId: string | null;
    combination: { id: string; name: string; shortName: string; stream: string | null } | null;
  }>;
  const streamsByCohort = new Map<string, Array<{ id: string; name: string; shortName: string; stream: string | null }>>();
  for (const course of cohortStreamCourses) {
    if (!course.cohortId || !course.combination) continue;
    const combination = course.combination;
    const streams = streamsByCohort.get(course.cohortId) ?? [];
    if (!streams.some((stream) => stream.id === combination.id)) {
      streams.push(combination);
      streamsByCohort.set(course.cohortId, streams);
    }
  }
  const nonSubjectLabels = new Set([
    ...school.combinations.flatMap((combination: { name: string; shortName: string }) => [combination.name, combination.shortName]),
    ...cohortList.flatMap((cohort) => [cohort.label, cohort.grade]),
  ].map(normalizeAlias));
  return {
    ...school,
    cohorts: cohortList.map((cohort) => ({
      ...cohort,
      combinations: streamsByCohort.get(cohort.id)?.length
        ? streamsByCohort.get(cohort.id)!
        : [cohort.combination],
    })),
    courseSubjects: courseSubjects
      .filter((course) => {
        const subject = course.subject?.trim();
        return Boolean(subject) &&
          !/^s[1-6]$/i.test(subject!) &&
          !nonSubjectLabels.has(normalizeAlias(subject!));
      })
      .map((course) => course.subject!)
      .sort((a, b) => a.localeCompare(b)),
  };
}

/** Every school, for the platform-wide consoles. */
export async function listSchoolsForPlatform(): Promise<
  Array<{ id: string; name: string; slug: string; isLegacy: boolean }>
> {
  await requireAdmin();
  return prisma.school.findMany({
    orderBy: [{ isLegacy: "asc" }, { name: "asc" }],
    select: { id: true, name: true, slug: true, isLegacy: true },
  });
}

/**
 * What the school console panel should say to this teacher.
 *
 * A school admin gets their own tools; a teacher who has asked to join a
 * school is told the request is waiting; a teacher with no school at all is
 * pointed at the school code. Teachers who already belong to a school see
 * nothing — they are just teachers.
 */
export type SchoolPanel =
  | {
      kind: "admin";
      id: string;
      name: string;
      href: string;
      teachers: number;
      cohorts: number;
      students: number;
    }
  | { kind: "pending"; name: string }
  | { kind: "none" }
  | { kind: "member"; name: string };

export async function getSchoolPanel(): Promise<SchoolPanel> {
  const user = await requireUser();
  const membership = await prisma.schoolMember.findFirst({
    where: { userId: user.id },
    select: {
      role: true,
      status: true,
      school: {
        select: {
          id: true,
          name: true,
          disabledAt: true,
          _count: {
            select: {
              members: { where: { status: "ACTIVE" } },
              cohorts: true,
            },
          },
          cohorts: {
            select: {
              _count: {
                select: {
                  members: {
                    where: { status: "ACTIVE", user: { role: "STUDENT" } },
                  },
                },
              },
            },
          },
        },
      },
    },
    orderBy: { requestedAt: "asc" },
  });

  if (!membership || membership.school.disabledAt) return { kind: "none" };

  const school = membership.school;
  if (membership.status === "PENDING") {
    return { kind: "pending", name: school.name };
  }
  if (membership.role !== "ADMIN") {
    return { kind: "member", name: school.name };
  }
  return {
    kind: "admin",
    id: school.id,
    name: school.name,
    href: `/admin?school=${school.id}`,
    teachers: school._count.members,
    cohorts: school._count.cohorts,
    students: school.cohorts.reduce(
      (total: number, cohort: { _count: { members: number } }) =>
        total + cohort._count.members,
      0,
    ),
  };
}

/**
 * Open claim disputes across a school's cohorts.
 *
 * The dispute queue was a dead end: the tab said "select a cohort to view
 * disputes" and offered nothing to select. An admin needs one list, across
 * every cohort they administer, ordered with the newest first. Each dispute
 * carries the cohort's other active members, because the student the number
 * belongs to has to be picked from a list, not typed.
 */
export async function listSchoolDisputes(schoolId: string) {
  await requireSchoolAdmin(schoolId);
  return prisma.claimDispute.findMany({
    where: {
      resolvedAt: null,
      member: { cohort: { schoolId } },
    },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      code: true,
      note: true,
      createdAt: true,
      member: {
        select: {
          id: true,
          cohortId: true,
          cohort: {
            select: {
              label: true,
              members: {
                where: { status: "ACTIVE" },
                select: {
                  id: true,
                  user: {
                    select: {
                      studentCode: true,
                      displayName: true,
                      nameAsImported: true,
                    },
                  },
                },
                orderBy: { user: { displayName: "asc" } },
              },
            },
          },
          user: {
            select: {
              studentCode: true,
              displayName: true,
              nameAsImported: true,
            },
          },
        },
      },
    },
  });
}

/** Terms for one school. Only that school's admin may read them. */
export async function listSchoolTerms(schoolId: string) {
  await requireSchoolAdmin(schoolId);
  return prisma.term.findMany({
    where: { schoolId },
    orderBy: [{ startsOn: "desc" }, { name: "asc" }],
    select: {
      id: true,
      academicYear: true,
      name: true,
      startsOn: true,
      endsOn: true,
      isActive: true,
    },
  });
}

/** The school the caller may administer, if any. */
export async function findAdminSchool(
  schoolId?: string | null,
): Promise<{ id: string; name: string } | null> {
  const user = await requireUser();
  const membership = await prisma.schoolMember.findFirst({
    where: {
      userId: user.id,
      role: "ADMIN",
      status: "ACTIVE",
      school: { disabledAt: null },
      ...(schoolId ? { schoolId } : {}),
    },
    select: { school: { select: { id: true, name: true } } },
    orderBy: { requestedAt: "asc" },
  });
  return membership?.school ?? null;
}

/**
 * Where the console links in the main navigation should point.
 *
 * A school admin reaches the school console through their own school; a
 * platform superuser reaches the platform console. Students and ordinary
 * teachers get neither.
 */
export async function getConsoleLinks(user: {
  id: string;
  role?: string;
  platformRole?: string;
}): Promise<{
  schoolHref: string | null;
  platformHref: string | null;
  joinSchoolHref: string | null;
}> {
  const membership = await prisma.schoolMember.findFirst({
    where: {
      userId: user.id,
      role: "ADMIN",
      status: "ACTIVE",
      school: { disabledAt: null },
    },
    select: { schoolId: true },
    orderBy: { requestedAt: "asc" },
  });

  return {
    schoolHref: membership ? `/admin?school=${membership.schoolId}` : null,
    platformHref: user.platformRole === "SUPERUSER" ? "/platform" : null,
    joinSchoolHref: await joinSchoolHrefFor(user),
  };
}

/**
 * The "join your school" link, for teachers who are not on a staff team yet.
 *
 * Teachers join a school with the school's own code; students join a cohort
 * instead. A teacher who already has a membership — approved or still pending
 * — is never asked to join again.
 */
async function joinSchoolHrefFor(user: {
  id: string;
  role?: string;
  platformRole?: string;
}): Promise<string | null> {
  if (user.role !== "TEACHER") return null;
  if (user.platformRole === "SUPERUSER") return null;
  const membership = await prisma.schoolMember.findFirst({
    where: { userId: user.id },
    select: { id: true },
  });
  return membership ? null : "/join-school";
}

