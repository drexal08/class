import "server-only";

import { prisma } from "@/lib/prisma";
import { requireCohortAccess, requireSchoolAdmin } from "@/lib/sdms/access";

/**
 * Cohort roster reads.
 *
 * These are about one class rather than one school, so they live apart from
 * the school-console reads.
 */

export async function getCohortRoster(cohortId: string) {
  await requireCohortAccess(cohortId);
  return prisma.cohort.findUnique({
    where: { id: cohortId },
    select: {
      id: true,
      schoolId: true,
      label: true,
      grade: true,
      academicYear: true,
      combination: { select: { name: true, stream: true } },
      school: { select: { name: true } },
      joinCodes: { where: { kind: "COHORT" }, select: { code: true }, take: 1 },
      members: {
        orderBy: { user: { displayName: "asc" } },
        select: {
          id: true,
          status: true,
          claimedAt: true,
          lastSignInAt: true,
          user: {
            select: { studentCode: true, displayName: true, gender: true },
          },
          disputes: { where: { resolvedAt: null }, select: { id: true }, take: 1 },
        },
      },
      courses: {
        select: {
          id: true,
          name: true,
          subject: true,
          section: true,
          kind: true,
          combination: { select: { name: true } },
        },
        orderBy: { name: "asc" },
      },
    },
  });
}

function csvCell(value: unknown): string {
  return `"${String(value ?? "").replace(/"/g, '""')}"`;
}

/**
 * The claim-status export.
 *
 * The status column carries the claim, not the membership: `CLAIMED`,
 * `UNCLAIMED` or `DISPUTED`. Membership status is a separate column, so a
 * student who left the class is not mistaken for one who never claimed.
 */
export async function exportClaimStatusCsv(cohortId: string): Promise<string> {
  const cohort = await prisma.cohort.findUnique({
    where: { id: cohortId },
    select: { schoolId: true },
  });
  if (!cohort) throw new Error("Cohort not found");
  await requireSchoolAdmin(cohort.schoolId);
  const roster = await getCohortRoster(cohortId);
  const rows = roster?.members ?? [];
  const lines = ["code,name,gender,claimed_at,last_sign_in,claim_status,membership_status"];
  for (const member of rows) {
    const claimState = member.disputes.length > 0
      ? "DISPUTED"
      : member.claimedAt
        ? "CLAIMED"
        : "UNCLAIMED";
    lines.push([
      csvCell(member.user.studentCode),
      csvCell(member.user.displayName),
      csvCell(member.user.gender),
      csvCell(member.claimedAt?.toISOString()),
      csvCell(member.lastSignInAt?.toISOString()),
      csvCell(claimState),
      csvCell(member.status),
    ].join(","));
  }
  return `${lines.join("\r\n")}\r\n`;
}
