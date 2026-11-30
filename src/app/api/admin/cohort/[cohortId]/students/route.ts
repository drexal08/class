import { NextResponse } from "next/server";

import { prisma } from "@/lib/prisma";
import { requireCohortManager } from "@/lib/sdms/access";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ cohortId: string }> };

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
  const { cohortId } = await context.params;
  await requireCohortManager(cohortId);

  const members = (await prisma.cohortMember.findMany({
    where: { cohortId, status: "ACTIVE", user: { role: "STUDENT" } },
    orderBy: [{ user: { studentCode: "asc" } }],
    select: {
      id: true,
      user: {
        select: {
          displayName: true,
          nameAsImported: true,
          studentCode: true,
        },
      },
    },
  })) as Array<{
    id: string;
    user: {
      displayName: string | null;
      nameAsImported: string | null;
      studentCode: string | null;
    };
  }>;

  return NextResponse.json(
    members.map((member) => ({
      id: member.id,
      name:
        member.user.displayName ??
        member.user.nameAsImported ??
        member.user.studentCode ??
        "Unnamed student",
      code: member.user.studentCode,
    })),
  );
}
