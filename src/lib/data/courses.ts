import "server-only";

import { cache } from "react";

import { requireAdmin, requireCourseAccess } from "@/lib/auth/guards";
import { getCurrentUser } from "@/lib/auth/session";
import { enabledSubjectNamesFor } from "@/lib/data/report-card";
import { prisma } from "@/lib/prisma";
import { reportStreamLabel } from "@/lib/school/report-streams";
import {
  subjectCoursesForCombination,
  type CohortJoinCourse,
} from "@/lib/sdms/cohort-join";
import { normalizeJoinCode } from "@/lib/sdms/codes";
import { resolveCourseAccess } from "@/lib/rules";

/**
 * Reads live here rather than in a `"use server"` file.
 *
 * Every export of a `"use server"` module becomes a public POST endpoint; these
 * functions are only ever reachable through a server render, so enrollment
 * checks cannot be bypassed by calling them directly.
 */

export type CourseSummary = Awaited<
  ReturnType<typeof listUserCourses>
>[number];

/**
 * One enrollment as the list view reads it.
 *
 * The Prisma client is reached through a lazy proxy, so the rows arrive
 * untyped; this names the shape instead of trusting the proxy.
 */
type EnrollmentRow = {
  role: import("@/generated/prisma/client").$Enums.Role;
  course: {
    id: string;
    name: string;
    section: string | null;
    subject: string | null;
    room: string | null;
    code: string;
    accent: string;
    archived: boolean;
    kind: "HOMEROOM" | "SUBJECT" | "STREAM";
    combination: { name: string } | null;
    teacher: { id: string; displayName: string | null; email: string };
    _count: { enrollments: number; assignments: number };
  };
};

/**
 * Whether a class belongs in a student's own list.
 *
 * A student sees the subjects the school admin set for their stream and the
 * homeroom they share with their cohort — never the roster-only stream class
 * or a subject the admin removed or disabled. Teachers keep every class.
 */
function studentCourseIsVisible(
  enrollment: EnrollmentRow,
  enabledSubjects: Set<string> | null,
): boolean {
  if (enrollment.role !== "STUDENT") return true;
  const course = enrollment.course;
  if (course.kind === "STREAM") return false;
  if (course.kind === "HOMEROOM") return true;
  // A subject class carrying the stream's combination name is a roster row,
  // not a mark-bearing subject, and must not be a class.
  if (course.combination?.name && course.combination.name === course.subject) {
    return false;
  }
  // No configured curriculum (a plain enrolled student) keeps what they
  // joined; a configured one hides everything the admin did not enable.
  if (!enabledSubjects) return true;
  const key = (course.subject ?? course.name).trim().toLocaleLowerCase("en");
  return enabledSubjects.has(key);
}

export async function listUserCourses(): Promise<
  Array<{
    id: string;
    name: string;
    section: string | null;
    subject: string | null;
    room: string | null;
    code: string;
    accent: string;
    archived: boolean;
    teacher: { id: string; displayName: string | null; email: string };
    _count: { enrollments: number; assignments: number };
    enrollmentRole: import("@/generated/prisma/client").$Enums.Role;
  }>
> {
  const user = await getCurrentUser();
  if (!user) return [];

  const enrollments = (await prisma.enrollment.findMany({
    where: {
      userId: user.id,
      active: true,
      course: {
        archived: false,
        OR: [{ schoolId: null }, { school: { disabledAt: null } }],
      },
    },
    orderBy: { createdAt: "desc" },
    select: {
      role: true,
      course: {
        select: {
          id: true,
          name: true,
          section: true,
          subject: true,
          room: true,
          code: true,
          accent: true,
          archived: true,
          kind: true,
          combination: { select: { name: true } },
          teacher: { select: { id: true, displayName: true, email: true } },
          _count: { select: { enrollments: true, assignments: true } },
        },
      },
    },
  })) as EnrollmentRow[];

  // A student's classes come from the curriculum the school admin set, so the
  // stream roster class ("S4", "Math and Science Stream One") and any subject
  // they removed or disabled never reach the dashboard.
  const enabledSubjects =
    user.role === "STUDENT" ? await enabledSubjectNamesFor(user.id) : null;

  return enrollments
    .filter((enrollment) => studentCourseIsVisible(enrollment, enabledSubjects))
    .map((enrollment) => ({
      ...enrollment.course,
      enrollmentRole: enrollment.role,
    }));
}

export async function listArchivedCourses(): Promise<
  Array<{
    id: string;
    name: string;
    section: string | null;
    subject: string | null;
    code: string;
    accent: string;
    archived: boolean;
    teacher: { id: string; displayName: string | null; email: string };
    enrollmentRole: import("@/generated/prisma/client").$Enums.Role;
  }>
> {
  const user = await getCurrentUser();
  if (!user) return [];

  const enrollments = await prisma.enrollment.findMany({
    where: {
      userId: user.id,
      active: true,
      course: {
        archived: true,
        OR: [{ schoolId: null }, { school: { disabledAt: null } }],
      },
    },
    orderBy: { createdAt: "desc" },
    select: {
      role: true,
      course: {
        select: {
          id: true,
          name: true,
          section: true,
          subject: true,
          code: true,
          accent: true,
          archived: true,
          teacher: { select: { id: true, displayName: true, email: true } },
        },
      },
    },
  });

  return enrollments.map((enrollment: {
    course: {
      id: string;
      name: string;
      section: string | null;
      subject: string | null;
      code: string;
      accent: string;
      archived: boolean;
      teacher: { id: string; displayName: string | null; email: string };
    };
    role: import("@/generated/prisma/client").$Enums.Role;
  }) => ({
    ...enrollment.course,
    enrollmentRole: enrollment.role,
  }));
}

/**
 * The course plus the caller's role in it. Returns `null` when the user is not
 * a member, so pages can render a 404 instead of leaking that it exists.
 */
export const getCourseForUser = cache(async (courseId: string) => {
  const user = await getCurrentUser();
  if (!user) return null;

  const course = await prisma.course.findUnique({
    where: { id: courseId },
    select: {
      id: true,
      name: true,
      section: true,
      subject: true,
      room: true,
      code: true,
      accent: true,
      archived: true,
      createdAt: true,
      teacherId: true,
      description: true,
      postPolicy: true,
      cohortId: true,
      schoolId: true,
      school: {
        select: {
          disabledAt: true,
          members: {
            where: { userId: user.id, status: "ACTIVE" },
            select: { role: true },
          },
        },
      },
      teacher: {
        select: { id: true, displayName: true, email: true, avatarUrl: true },
      },
      enrollments: {
        where: { userId: user.id },
        select: { role: true, active: true },
      },
      _count: { select: { enrollments: true } },
    },
  });
  if (!course || course.school?.disabledAt) return null;

  const enrollment = course.enrollments[0] ?? null;
  const schoolAdmin = course.school?.members[0]?.role === "ADMIN";
  if (enrollment && !enrollment.active && !schoolAdmin) return null;
  const resolved = resolveCourseAccess({ isAdmin: user.isAdmin, enrollment });
  const access = resolved ?? (schoolAdmin
    ? { role: "TEACHER" as const, isTeacher: true, canManage: true, isEnrolled: false }
    : null);
  if (!access) return null;

  const { enrollments: _enrollments, ...rest } = course;
  return {
    ...rest,
    viewerRole: access.role,
    isTeacher: access.isTeacher,
    canManage: access.canManage,
    isEnrolled: access.isEnrolled,
  };
});

/**
 * The cohort a cohort code opens: its streams and the subjects in each.
 *
 * A cohort code is not a class code. It stands for the whole year group,
 * so the student picks a stream and is given the classes that stream is
 * taught with.
 */
async function resolveCohortTarget(
  cohortId: string,
  code: string,
  userId: string,
) {
  const cohort = await prisma.cohort.findUnique({
    where: { id: cohortId },
    select: {
      id: true,
      label: true,
      grade: true,
      academicYear: true,
      archivedAt: true,
      school: { select: { disabledAt: true } },
      members: {
        where: { userId },
        select: { status: true },
        take: 1,
      },
      courses: {
        where: { archived: false, kind: { in: ["STREAM", "SUBJECT"] } },
        orderBy: { name: "asc" },
        select: {
          id: true,
          name: true,
          kind: true,
          subject: true,
          section: true,
          combinationId: true,
          combination: { select: { id: true, name: true, shortName: true } },
          enrollments: {
            where: { userId, role: "STUDENT", active: true },
            select: { id: true },
            take: 1,
          },
        },
      },
    },
  });

  if (!cohort || cohort.archivedAt || cohort.school.disabledAt) return null;

  const courses = cohort.courses as Array<CohortJoinCourse & {
    combination: { id: string; name: string; shortName: string } | null;
    enrollments: Array<{ id: string }>;
  }>;
  const streams = courses
    .filter((course) => course.kind === "STREAM" && course.combination)
    .map((streamCourse) => {
      const combination = streamCourse.combination!;
      const subjects = subjectCoursesForCombination(courses, combination);
      return {
        id: streamCourse.id,
        combinationId: combination.id,
        label: reportStreamLabel(combination),
        subjects: [...new Set(subjects.map((subject) => subject.subject ?? subject.name))],
        alreadyJoined: streamCourse.enrollments.length > 0,
      };
    });
  if (streams.length === 0) return null;

  const activeMember = (cohort.members as Array<{ status: string }>).some(
    (member) => member.status === "ACTIVE",
  );
  const currentStream = activeMember
    ? streams.find((stream) => stream.alreadyJoined)
    : undefined;

  return {
    kind: "cohort" as const,
    id: cohort.id,
    code,
    label: cohort.label,
    grade: cohort.grade,
    academicYear: cohort.academicYear,
    currentStreamCourseId: currentStream?.id ?? null,
    currentStreamLabel: currentStream?.label ?? null,
    streams,
  };
}

/** Resolves a legacy class code or an SDMS cohort code for the join screen. */
export async function getJoinTargetByCode(code: string) {
  const user = await getCurrentUser();
  if (!user) return null;

  const normalizedCode = normalizeJoinCode(code);
  if (!normalizedCode || normalizedCode.startsWith("SCH-")) return null;

  const joinCode = await prisma.joinCode.findUnique({
    where: { code: normalizedCode },
    select: { kind: true, cohortId: true, courseId: true },
  });

  if (joinCode?.kind === "COHORT" && joinCode.cohortId) {
    return resolveCohortTarget(joinCode.cohortId, normalizedCode, user.id);
  }

  // Existing teacher-created classes keep their own codes. SDMS COURSE codes
  // resolve through JoinCode, while older codes may only exist on Course.code.
  const course = joinCode?.courseId
    ? await prisma.course.findUnique({
        where: { id: joinCode.courseId },
        select: {
          id: true,
          name: true,
          section: true,
          subject: true,
          accent: true,
          archived: true,
          school: { select: { disabledAt: true } },
          teacher: { select: { displayName: true, email: true, avatarUrl: true } },
          _count: { select: { enrollments: true } },
          enrollments: {
            where: { userId: user.id, active: true },
            select: { id: true },
          },
        },
      })
    : await prisma.course.findUnique({
        where: { code: normalizedCode },
        select: {
          id: true,
          name: true,
          section: true,
          subject: true,
          accent: true,
          archived: true,
          school: { select: { disabledAt: true } },
          teacher: { select: { displayName: true, email: true, avatarUrl: true } },
          _count: { select: { enrollments: true } },
          enrollments: {
            where: { userId: user.id, active: true },
            select: { id: true },
          },
        },
      });
  if (!course || course.school?.disabledAt) return null;

  const { enrollments, ...rest } = course;
  return {
    kind: "course" as const,
    ...rest,
    alreadyEnrolled: enrollments.length > 0,
  };
}

export async function listCourseMembers(
  courseId: string,
): Promise<
  Array<{
    id: string;
    role: import("@/generated/prisma/client").$Enums.Role;
    muted: boolean;
    createdAt: Date;
    user: {
      id: string;
      displayName: string | null;
      email: string | null;
      avatarUrl: string | null;
    };
  }>
> {
  const context = await requireCourseAccess(courseId);

  const members = await prisma.enrollment.findMany({
    where: { courseId, active: true },
    orderBy: [{ role: "asc" }, { user: { displayName: "asc" } }],
    select: {
      id: true,
      role: true,
      muted: true,
      createdAt: true,
      user: {
        select: {
          id: true,
          displayName: true,
          email: true,
          avatarUrl: true,
        },
      },
    },
  });

  // Students see classmates but not their email addresses; teachers manage the
  // roster and need them.
  return members.map((member: {
    id: string;
    role: import("@/generated/prisma/client").$Enums.Role;
    muted: boolean;
    createdAt: Date;
    user: { id: string; displayName: string | null; email: string | null; avatarUrl: string | null };
  }) => ({
    ...member,
    user: {
      ...member.user,
      email: context.isTeacher ? member.user.email : null,
    },
  }));
}

/** Directory listing for the admin console. Administrators only. */
export async function listAllUsers(query?: string) {
  await requireAdmin();

  return prisma.user.findMany({
    where: query
      ? {
          OR: [
            { email: { contains: query, mode: "insensitive" } },
            { displayName: { contains: query, mode: "insensitive" } },
          ],
        }
      : undefined,
    orderBy: { createdAt: "desc" },
    take: 100,
    select: {
      id: true,
      email: true,
      displayName: true,
      avatarUrl: true,
      role: true,
      isAdmin: true,
      createdAt: true,
      _count: { select: { enrollments: true, createdCourses: true } },
    },
  });
}

export async function getInstitutionStats() {
  await requireAdmin();

  const [users, courses, assignments, submissions] = await Promise.all([
    prisma.user.count(),
    prisma.course.count({ where: { archived: false } }),
    prisma.assignment.count(),
    prisma.submission.count({ where: { status: { in: ["GRADED", "RETURNED"] } } }),
  ]);

  return { users, courses, assignments, graded: submissions };
}
