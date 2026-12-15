import { NextResponse } from "next/server";
import { z } from "zod";

import { requireSuperuser } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";

const searchSchema = z.object({
  q: z.string().max(100).default(""),
  type: z.enum(["all", "schools", "users", "cohorts", "courses"]).default("all"),
  /**
   * Narrows the accounts by role.
   *
   * A cohort is a group of people, not a person, so it has no role. The
   * filter is accepted here and applied only to the accounts, which keeps the
   * two kinds of record from being counted as one.
   */
  role: z.enum(["all", "STUDENT", "TEACHER"]).default("all"),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type SearchKind = "schools" | "users" | "cohorts" | "courses";

/**
 * The rows and the true total for one kind of record.
 *
 * The rows are capped so a broad search cannot pull the whole platform into
 * the browser. The count is not capped: a header that says "Accounts (25)"
 * when there are 65 students is a lie, and it is the reason an operator
 * cannot trust what the console tells them.
 */
type SearchOutcome<T> = { rows: T[]; total: number };

/** The rows of one kind, and how many matched in total. */
async function searchOne<T>(
  findMany: (take: number) => Promise<T[]>,
  count: () => Promise<number>,
  limit: number,
): Promise<SearchOutcome<T>> {
  const [rows, total] = await Promise.all([findMany(limit), count()]);
  return { rows, total };
}

async function searchSchools(q: string, limit: number): Promise<SearchOutcome<unknown>> {
  const where = q
    ? {
        OR: [
          { name: { contains: q, mode: "insensitive" as const } },
          { slug: { contains: q, mode: "insensitive" as const } },
        ],
      }
    : {};
  return searchOne(
    (take) =>
      prisma.school.findMany({
        where,
        take,
        select: {
          id: true,
          name: true,
          slug: true,
          isLegacy: true,
          disabledAt: true,
          joinCodes: { where: { kind: "SCHOOL" }, select: { code: true }, take: 1 },
        },
      }),
    () => prisma.school.count({ where }),
    limit,
  );
}

async function searchUsers(
  q: string,
  role: string,
  limit: number,
): Promise<SearchOutcome<unknown>> {
  const where = {
    ...(q
      ? {
          OR: [
            { email: { contains: q, mode: "insensitive" as const } },
            { displayName: { contains: q, mode: "insensitive" as const } },
            { studentCode: { contains: q, mode: "insensitive" as const } },
          ],
        }
      : {}),
    ...(role === "all" ? {} : { role }),
    archivedAt: null,
  };
  return searchOne(
    (take) =>
      prisma.user.findMany({
        where,
        take,
        orderBy: [{ role: "asc" }, { displayName: "asc" }, { email: "asc" }],
        select: {
          id: true,
          email: true,
          displayName: true,
          studentCode: true,
          role: true,
          platformRole: true,
          authKind: true,
          createdAt: true,
          _count: { select: { enrollments: true, createdCourses: true } },
        },
      }),
    () => prisma.user.count({ where }),
    limit,
  );
}

async function searchCohorts(q: string, limit: number): Promise<SearchOutcome<unknown>> {
  const where = {
    ...(q
      ? {
          OR: [
            { label: { contains: q, mode: "insensitive" as const } },
            { grade: { contains: q, mode: "insensitive" as const } },
          ],
        }
      : {}),
    archivedAt: null,
  };
  return searchOne(
    (take) =>
      prisma.cohort.findMany({
        where,
        take,
        select: {
          id: true,
          label: true,
          grade: true,
          academicYear: true,
          school: { select: { id: true, name: true } },
          combination: { select: { name: true } },
          _count: { select: { members: true } },
        },
      }),
    () => prisma.cohort.count({ where }),
    limit,
  );
}

async function searchCourses(q: string, limit: number): Promise<SearchOutcome<unknown>> {
  const where = q
    ? {
        OR: [
          { name: { contains: q, mode: "insensitive" as const } },
          { code: { contains: q, mode: "insensitive" as const } },
          { subject: { contains: q, mode: "insensitive" as const } },
        ],
      }
    : {};
  return searchOne(
    (take) =>
      prisma.course.findMany({
        where,
        take,
        select: {
          id: true,
          name: true,
          code: true,
          subject: true,
          kind: true,
          school: { select: { id: true, name: true } },
          cohort: { select: { id: true, label: true } },
          teacher: { select: { displayName: true, email: true } },
          _count: { select: { enrollments: true } },
        },
      }),
    () => prisma.course.count({ where }),
    limit,
  );
}

/** The search for each kind, in the order the console shows them. */
const SEARCHERS: Record<
  SearchKind,
  (q: string, role: string, limit: number) => Promise<SearchOutcome<unknown>>
> = {
  schools: (q, _role, limit) => searchSchools(q, limit),
  users: (q, role, limit) => searchUsers(q, role, limit),
  cohorts: (q, _role, limit) => searchCohorts(q, limit),
  courses: (q, _role, limit) => searchCourses(q, limit),
};

export async function GET(request: Request) {
  await requireSuperuser();

  const { searchParams } = new URL(request.url);
  const parsed = searchSchema.safeParse({
    q: searchParams.get("q"),
    // An absent parameter has to arrive as undefined: zod's default only
    // stands in for a missing key, not for an explicit null.
    type: searchParams.get("type") ?? undefined,
    role: searchParams.get("role") ?? undefined,
    limit: searchParams.get("limit") ?? undefined,
  });

  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid query" }, { status: 400 });
  }

  const { q, type, role, limit } = parsed.data;
  const kinds: SearchKind[] =
    type === "all" ? ["schools", "users", "cohorts", "courses"] : [type];

  const results: Record<string, unknown[]> = {};
  const totals: Record<string, number> = {};

  await Promise.all(
    kinds.map(async (kind) => {
      const outcome = await SEARCHERS[kind](q, role, limit);
      results[kind] = outcome.rows;
      totals[kind] = outcome.total;
    }),
  );

  return NextResponse.json({ ...results, totals });
}
