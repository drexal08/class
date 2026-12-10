import "server-only";

import { cache } from "react";

import { requireAdmin, requireCourseAccess } from "@/lib/auth/guards";
import { getCurrentUser } from "@/lib/auth/session";
import { enabledSubjectNamesFor } from "@/lib/data/report-card";
import { prisma } from "@/lib/prisma";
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

  const { enrollments, ...rest } = course;
  return {
    ...rest,
    viewerRole: access.role,
    isTeacher: access.isTeacher,
    canManage: access.canManage,
    isEnrolled: access.isEnrolled,
  };
});

/** Looks up a class from an invite code, for the join confirmation screen. */
export async function getCourseByCode(code: string) {
  const user = await getCurrentUser();
  if (!user) return null;

  const normalizedCode = code.trim().toUpperCase();
  let course: typeof prisma.course extends { findUnique: (args: any) => any } ? any : never;

  // Handle different code types: SCH- (school), CLS- (cohort/course), legacy 7-char (course)
  if (normalizedCode.startsWith("SCH-")) {
    // School code - redirect to join-school page
    return null;
  } else if (normalizedCode.startsWith("CLS-")) {
    // Cohort/course code - look up the course by code
    course = await prisma.course.findUnique({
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
  } else if (/^[A-Z0-9]{7}$/.test(normalizedCode)) {
    // Legacy 7-character course code
    course = await prisma.course.findUnique({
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
  } else {
    // Unknown format
    return null;
  }

  if (!course || course.school?.disabledAt) return null;

  const { enrollments, ...rest } = course;
  return { ...rest, alreadyEnrolled: enrollments.length > 0 };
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
