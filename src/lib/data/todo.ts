import "server-only";

import { getCurrentUser } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";

const courseSelect = {
  select: { id: true, name: true, accent: true },
} as const;

/**
 * Cross-class work list for a student.
 *
 * Split the way a student actually thinks about it: what is still to do, what
 * was missed, and what is finished.
 */
export async function getStudentTodo() {
  const user = await getCurrentUser();
  if (!user) return { assigned: [], missing: [], done: [] };

  const assignments = await prisma.assignment.findMany({
    where: {
      published: true,
      type: { not: "MATERIAL" },
      course: {
        archived: false,
        enrollments: { some: { userId: user.id, role: "STUDENT" } },
      },
    },
    orderBy: [{ dueDate: "asc" }, { createdAt: "desc" }],
    select: {
      id: true,
      title: true,
      dueDate: true,
      maxPoints: true,
      type: true,
      course: courseSelect,
      submissions: {
        where: { studentId: user.id },
        select: { status: true, grade: true },
      },
    },
  });

  const now = Date.now();
  const items = assignments.map(({
    submissions,
    ...assignment
  }: {
    submissions: Array<{ status: string; grade: number | null }>;
    id: string;
    title: string;
    dueDate: Date | null;
    maxPoints: number;
    type: import("@/generated/prisma/client").$Enums.AssignmentType;
    course: { id: string; name: string; accent: string };
  }) => ({
    ...assignment,
    submission: submissions[0] ?? null,
  }));

  const outstanding = items.filter(
    (item: { submission: { status: string } | null }) => !item.submission || item.submission.status === "ASSIGNED",
  );

  return {
    assigned: outstanding.filter(
      (item: { dueDate: Date | null }) => !item.dueDate || new Date(item.dueDate).getTime() >= now,
    ),
    missing: outstanding.filter(
      (item: { dueDate: Date | null }) => item.dueDate && new Date(item.dueDate).getTime() < now,
    ),
    done: items.filter(
      (item: { submission: { status: string } | null }) => item.submission && item.submission.status !== "ASSIGNED",
    ),
  };
}

/**
 * Small, count-backed student work preview for the dashboard.
 * The full list belongs on /todo; the landing page only needs enough rows to
 * point the student at their next action.
 */
export async function getStudentDashboardQueue(limit = 4) {
  const user = await getCurrentUser();
  if (!user) {
    return { missing: [], assigned: [], missingCount: 0, assignedCount: 0 };
  }

  const now = new Date();
  const take = Math.max(1, Math.min(limit, 8));
  const outstandingWhere = {
    published: true,
    type: { not: "MATERIAL" as const },
    course: {
      archived: false,
      enrollments: {
        some: { userId: user.id, role: "STUDENT" as const, active: true },
      },
    },
    OR: [
      { submissions: { none: { studentId: user.id } } },
      { submissions: { some: { studentId: user.id, status: "ASSIGNED" as const } } },
    ],
  };
  const missingWhere = {
    ...outstandingWhere,
    dueDate: { lt: now },
  };
  const assignedWhere = {
    ...outstandingWhere,
    OR: [
      ...outstandingWhere.OR,
    ],
    AND: [
      {
        OR: [
          { dueDate: { gte: now } },
          { dueDate: null },
        ],
      },
    ],
  };
  const select = {
    id: true,
    title: true,
    dueDate: true,
    course: courseSelect,
  } as const;

  const [missing, assigned, missingCount, assignedCount] = await Promise.all([
    prisma.assignment.findMany({
      where: missingWhere,
      orderBy: [{ dueDate: "desc" }, { createdAt: "desc" }],
      take,
      select,
    }),
    prisma.assignment.findMany({
      where: assignedWhere,
      orderBy: [{ dueDate: "asc" }, { createdAt: "desc" }],
      take,
      select,
    }),
    prisma.assignment.count({ where: missingWhere }),
    prisma.assignment.count({ where: assignedWhere }),
  ]);

  return { missing, assigned, missingCount, assignedCount };
}

/** Cross-class review queue for a teacher: what is waiting to be marked. */
export async function getTeacherTodo() {
  const user = await getCurrentUser();
  if (!user) return { toReview: [], graded: [] };

  const assignments = await prisma.assignment.findMany({
    where: {
      type: { not: "MATERIAL" },
      course: {
        archived: false,
        enrollments: { some: { userId: user.id, role: "TEACHER" } },
      },
    },
    orderBy: [{ dueDate: "asc" }, { createdAt: "desc" }],
    select: {
      id: true,
      title: true,
      dueDate: true,
      maxPoints: true,
      type: true,
      course: courseSelect,
      submissions: {
        select: { status: true },
      },
    },
  });

  const items = assignments.map(({
    submissions,
    ...assignment
  }: {
    submissions: Array<{ status: string }>;
    id: string;
    title: string;
    dueDate: Date | null;
    maxPoints: number;
    type: import("@/generated/prisma/client").$Enums.AssignmentType;
    course: { id: string; name: string; accent: string };
  }) => {
    const turnedIn = submissions.filter((s: { status: string }) =>
      ["SUBMITTED", "LATE"].includes(s.status),
    ).length;
    const graded = submissions.filter((s: { status: string }) =>
      ["GRADED", "RETURNED"].includes(s.status),
    ).length;

    return { ...assignment, turnedIn, graded };
  });

  return {
    toReview: items.filter((item: { turnedIn: number; graded: number }) => item.turnedIn > 0),
    graded: items.filter((item: { turnedIn: number; graded: number }) => item.turnedIn === 0 && item.graded > 0),
  };
}

/** A bounded review queue for the dashboard; the full history stays on /todo. */
export async function getTeacherDashboardQueue(limit = 4) {
  const user = await getCurrentUser();
  if (!user) return [];

  const assignments = (await prisma.assignment.findMany({
    where: {
      published: true,
      type: { not: "MATERIAL" },
      course: {
        archived: false,
        enrollments: { some: { userId: user.id, role: "TEACHER", active: true } },
      },
      submissions: { some: { status: { in: ["SUBMITTED", "LATE"] } } },
    },
    orderBy: [{ dueDate: "asc" }, { createdAt: "desc" }],
    take: Math.max(1, Math.min(limit, 8)),
    select: {
      id: true,
      title: true,
      dueDate: true,
      course: courseSelect,
      _count: {
        select: {
          submissions: { where: { status: { in: ["SUBMITTED", "LATE"] } } },
        },
      },
    },
  })) as Array<{
    id: string;
    title: string;
    dueDate: Date | null;
    course: { id: string; name: string; accent: string };
    _count: { submissions: number };
  }>;

  return assignments.map(({ _count, ...assignment }) => ({
    ...assignment,
    turnedIn: _count.submissions,
  }));
}

/**
 * The work waiting in each of a student's classes.
 *
 * The class cards on the dashboard answer "where is my work?", so each one
 * carries its own count rather than the number of people in the class. The
 * query is one row per assignment, not one per student, so the cost does not
 * grow with the size of the school.
 */
export async function getStudentWorkByCourse(
  courseIds: string[],
): Promise<Map<string, { todo: number; missing: number }>> {
  const user = await getCurrentUser();
  const summary = new Map<string, { todo: number; missing: number }>();
  if (!user || courseIds.length === 0) return summary;

  const now = new Date();
  const assignments = await prisma.assignment.findMany({
    where: {
      published: true,
      type: { not: "MATERIAL" },
      courseId: { in: courseIds },
      OR: [
        { submissions: { none: { studentId: user.id } } },
        { submissions: { some: { studentId: user.id, status: "ASSIGNED" } } },
      ],
    },
    select: {
      courseId: true,
      dueDate: true,
      submissions: {
        where: { studentId: user.id },
        select: { status: true },
      },
    },
  });

  for (const assignment of assignments) {
    const submission = assignment.submissions[0];
    // A submitted or graded assignment is not outstanding.
    if (submission && submission.status !== "ASSIGNED") continue;
    const current = summary.get(assignment.courseId) ?? { todo: 0, missing: 0 };
    const late = assignment.dueDate !== null && assignment.dueDate < now;
    if (late) current.missing += 1;
    else current.todo += 1;
    summary.set(assignment.courseId, current);
  }

  return summary;
}

/** Dated assignments for the classes a student studies or a teacher owns. */
export async function getCalendarItems(): Promise<{
  viewer: "TEACHER" | "STUDENT";
  items: Array<{
    id: string;
    title: string;
    dueDate: Date | null;
    type: import("@/generated/prisma/client").$Enums.AssignmentType;
    maxPoints: number;
    course: {
      id: string;
      name: string;
      accent: string;
    };
    submissions: Array<{ status: import("@/generated/prisma/client").$Enums.SubmissionState }>;
  }>;
}> {
  const user = await getCurrentUser();
  if (!user) return { viewer: "STUDENT", items: [] };
  const viewer = user.role === "TEACHER" ? "TEACHER" : "STUDENT";

  const items = await prisma.assignment.findMany({
    where: {
      dueDate: { not: null },
      published: true,
      course: {
        archived: false,
        enrollments: { some: { userId: user.id, role: viewer } },
      },
    },
    orderBy: { dueDate: "asc" },
    select: {
      id: true,
      title: true,
      dueDate: true,
      type: true,
      maxPoints: true,
      course: courseSelect,
      submissions: {
        where: { studentId: user.id },
        select: { status: true },
      },
    },
  });
  return { viewer, items };
}
