import { NextResponse } from "next/server";
import { z } from "zod";

import { requireSuperuser } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";

const searchSchema = z.object({
  q: z.string().max(100).default(""),
  type: z.enum(["all", "schools", "users", "cohorts", "courses"]).default("all"),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  await requireSuperuser();

  const { searchParams } = new URL(request.url);
  const parsed = searchSchema.safeParse({
    q: searchParams.get("q"),
    // An absent parameter has to arrive as undefined: zod's default only
    // stands in for a missing key, not for an explicit null.
    type: searchParams.get("type") ?? undefined,
    limit: searchParams.get("limit") ?? undefined,
  });

  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid query" }, { status: 400 });
  }

  const { q, type, limit } = parsed.data;

  const results: Record<string, unknown[]> = {};

  if (type === "all" || type === "schools") {
    results.schools = await prisma.school.findMany({
      where: {
        ...(q ? { OR: [
          { name: { contains: q, mode: "insensitive" as const } },
          { slug: { contains: q, mode: "insensitive" as const } },
        ] } : {}),
      },
      take: limit,
      select: {
        id: true,
        name: true,
        slug: true,
        isLegacy: true,
        disabledAt: true,
        joinCodes: { where: { kind: "SCHOOL" }, select: { code: true }, take: 1 },
      },
    });
  }

  if (type === "all" || type === "users") {
    results.users = await prisma.user.findMany({
      where: {
        ...(q ? { OR: [
          { email: { contains: q, mode: "insensitive" as const } },
          { displayName: { contains: q, mode: "insensitive" as const } },
          { studentCode: { contains: q, mode: "insensitive" as const } },
        ] } : {}),
        archivedAt: null,
      },
      take: limit,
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
    });
  }

  if (type === "all" || type === "cohorts") {
    results.cohorts = await prisma.cohort.findMany({
      where: {
        ...(q ? { OR: [
          { label: { contains: q, mode: "insensitive" as const } },
          { grade: { contains: q, mode: "insensitive" as const } },
        ] } : {}),
        archivedAt: null,
      },
      take: limit,
      select: {
        id: true,
        label: true,
        grade: true,
        academicYear: true,
        school: { select: { id: true, name: true } },
        combination: { select: { name: true } },
        _count: { select: { members: true } },
      },
    });
  }

  if (type === "all" || type === "courses") {
    results.courses = await prisma.course.findMany({
      where: {
        ...(q ? { OR: [
          { name: { contains: q, mode: "insensitive" as const } },
          { code: { contains: q, mode: "insensitive" as const } },
          { subject: { contains: q, mode: "insensitive" as const } },
        ] } : {}),
      },
      take: limit,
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
    });
  }

  return NextResponse.json(results);
}
