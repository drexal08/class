import "server-only";

import { prisma } from "@/lib/prisma";

/** Empty assignment target means every student enrolled in the course. */
export async function studentMatchesStreamTarget(
  studentId: string,
  cohortId: string | null,
  targetCombinationIds: string[],
): Promise<boolean> {
  if (targetCombinationIds.length === 0) return true;
  if (!cohortId) return false;
  const streams = (await prisma.enrollment.findMany({
    where: {
      userId: studentId,
      role: "STUDENT",
      active: true,
      course: {
        cohortId,
        kind: "STREAM",
        combinationId: { in: targetCombinationIds },
      },
    },
    select: { id: true },
    take: 1,
  })) as Array<{ id: string }>;
  return streams.length > 0;
}
