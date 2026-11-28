import { NextResponse } from "next/server";

import { prisma } from "@/lib/prisma";
import { requireCohortManager } from "@/lib/sdms/access";
import { csvRow } from "@/lib/sdms/csv";
import { defaultCohortPassword } from "@/lib/sdms/import-normalization";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type MemberRow = {
  id: string;
  status: string;
  claimedAt: Date | null;
  user: {
    studentCode: string | null;
    displayName: string | null;
    email: string;
    passwordOverridden: boolean;
  };
};

type ClaimStatus = "CLAIMED" | "UNCLAIMED" | "DISPUTED";

/**
 * The handout sheet an admin gives the class: one line per imported student
 * with the code they sign in with, the password they start with, and whether
 * that student has actually claimed their profile yet.
 *
 * The rows come from the import's roster snapshot, not from the live cohort
 * membership, so the file describes the import the admin clicked on. A
 * custom password is never stored anywhere — the browser sends it once at
 * commit time and the server forgets it — so that column says so instead of
 * inventing a password that would not work.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string; importId: string }> }
) {
  const { id: cohortId, importId } = await params;
  await requireCohortManager(cohortId);

  const importRecord = await prisma.cohortImport.findUnique({
    where: { id: importId, cohortId },
    select: {
      id: true,
      fileName: true,
      cohortId: true,
      schoolId: true,
      passwordPolicy: true,
      roster: true,
      createdAt: true,
      cohort: {
        select: {
          label: true,
          passwordSeedYear: true,
          passwordPolicy: true,
        },
      },
    },
  });

  if (!importRecord) {
    return NextResponse.json({ error: "Import not found" }, { status: 404 });
  }

  const members = (await prisma.cohortMember.findMany({
    where: { cohortId },
    orderBy: { user: { studentCode: "asc" } },
    select: {
      id: true,
      status: true,
      claimedAt: true,
      user: {
        select: {
          studentCode: true,
          displayName: true,
          email: true,
          passwordOverridden: true,
        },
      },
    },
  })) as MemberRow[];

  // An open dispute is what the admin needs to act on, so it outranks the
  // claimed flag in the export.
  const disputedMemberIds = new Set(
    (
      (await prisma.claimDispute.findMany({
        where: { memberId: { in: members.map((member) => member.id) }, resolvedAt: null },
        select: { memberId: true },
      })) as Array<{ memberId: string }>
    ).map((dispute) => dispute.memberId),
  );

  const memberByCode = new Map(
    members
      .filter((member) => member.user.studentCode)
      .map((member) => [member.user.studentCode as string, member]),
  );

  const policy =
    importRecord.passwordPolicy === "CUSTOM" ||
    importRecord.cohort.passwordPolicy === "CUSTOM"
      ? "CUSTOM"
      : "DEFAULT";
  const defaultPassword = defaultCohortPassword(
    importRecord.cohort.passwordSeedYear,
  );

  // The roster is the list of codes the import wrote. Older imports predate
  // the snapshot, so they fall back to the live membership of that cohort.
  const storedRoster: unknown = importRecord.roster;
  const roster: string[] = Array.isArray(storedRoster)
    ? storedRoster.filter(
        (code): code is string => typeof code === "string" && code.length > 0,
      )
    : members
        .map((member) => member.user.studentCode)
        .filter((code): code is string => Boolean(code));

  const lines = [
    csvRow([
      "student_code",
      "display_name",
      "email",
      "cohort",
      "claim_status",
      "membership_status",
      "password",
      "import_file",
      "imported_at",
    ]),
  ];

  for (const code of roster) {
    const member = memberByCode.get(code);

    if (!member) {
      lines.push(
        csvRow([
          code,
          "",
          "",
          importRecord.cohort.label,
          "UNCLAIMED",
          "MISSING",
          "not in the cohort roster",
          importRecord.fileName,
          importRecord.createdAt.toISOString(),
        ]),
      );
      continue;
    }

    const claimStatus: ClaimStatus = disputedMemberIds.has(member.id)
      ? "DISPUTED"
      : member.claimedAt
        ? "CLAIMED"
        : "UNCLAIMED";

    const password =
      policy === "CUSTOM"
        ? "custom password set at import time"
        : member.user.passwordOverridden
          ? "changed by the student"
          : defaultPassword;

    lines.push(
      csvRow([
        code,
        member.user.displayName,
        member.user.email,
        importRecord.cohort.label,
        claimStatus,
        member.status,
        password,
        importRecord.fileName,
        importRecord.createdAt.toISOString(),
      ]),
    );
  }

  return new NextResponse(lines.join("\r\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="credentials-${importRecord.cohort.label.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}.csv"`,
    },
  });
}
