import { NextResponse } from "next/server";

import { prisma } from "@/lib/prisma";
import { reportStreamLabel } from "@/lib/school/report-streams";
import { requireCohortManager } from "@/lib/sdms/access";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * The students on a cohort's roster.
 *
 * The promotion form needs the roster to show who moves on and who stays
 * behind, but the school console does not carry every student's name in its
 * props: a school with a few thousand students would send all of them to the
 * browser on every console visit. The list is therefore fetched when the
 * cohort is opened.
 */
export async function GET(_request: Request, context: RouteContext) {
  const { id: cohortId } = await context.params;
  await requireCohortManager(cohortId);

  const members = (await prisma.cohortMember.findMany({
    where: { cohortId, status: "ACTIVE", user: { role: "STUDENT" } },
    orderBy: [{ user: { studentCode: "asc" } }],
    select: {
      id: true,
      user: {
        select: {
          id: true,
          displayName: true,
          nameAsImported: true,
          studentCode: true,
        },
      },
    },
  })) as Array<{
    id: string;
    user: {
      id: string;
      displayName: string | null;
      nameAsImported: string | null;
      studentCode: string | null;
    };
  }>;

  const userIds = members.map((member) => member.user.id);
  const streamEnrollments = userIds.length
    ? await prisma.enrollment.findMany({
        where: {
          role: "STUDENT",
          active: true,
          userId: { in: userIds },
          course: { cohortId, kind: "STREAM", combinationId: { not: null } },
        },
        select: { userId: true, course: { select: { combination: { select: { name: true, shortName: true } } } } },
      })
    : [];
  const streamByUserId = new Map<string, string>();
  for (const enrollment of streamEnrollments) {
    const combination = enrollment.course.combination;
    if (combination) {
      streamByUserId.set(enrollment.userId, reportStreamLabel({
        id: enrollment.userId,
        name: combination.name,
        shortName: combination.shortName,
      }));
    }
  }

  return NextResponse.json(
    members.map((member) => ({
      id: member.id,
      name:
        member.user.displayName ??
        member.user.nameAsImported ??
        member.user.studentCode ??
        "Unnamed student",
      code: member.user.studentCode,
      stream: streamByUserId.get(member.user.id) ?? "Unassigned",
    })),
  );
}
