import { NextResponse } from "next/server";

import { requireCohortManager } from "@/lib/sdms/access";
import { defaultCohortPassword } from "@/lib/sdms/import-normalization";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function csvCell(value: string | null): string {
  return `"${String(value ?? "").replace(/"/g, '""')}"`;
}

/**
 * The handout sheet an admin gives the class: one line per student with the
 * code they sign in with and the password they start with.
 *
 * A custom password is never stored anywhere — the browser sends it once at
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
    where: { cohortId, status: "ACTIVE" },
    orderBy: { user: { studentCode: "asc" } },
    select: {
      user: {
        select: {
          studentCode: true,
          displayName: true,
          email: true,
        },
      },
    },
  })) as Array<{
    user: { studentCode: string | null; displayName: string | null; email: string };
  }>;

  const policy =
    importRecord.passwordPolicy === "CUSTOM" ||
    importRecord.cohort.passwordPolicy === "CUSTOM"
      ? "CUSTOM"
      : "DEFAULT";
  const password =
    policy === "DEFAULT"
      ? defaultCohortPassword(importRecord.cohort.passwordSeedYear)
      : "custom password set at import time";

  const lines = [
    [
      "student_code",
      "display_name",
      "email",
      "cohort",
      "password",
      "import_file",
      "imported_at",
    ]
      .map(csvCell)
      .join(","),
  ];

  for (const member of members) {
    lines.push(
      [
        member.user.studentCode,
        member.user.displayName,
        member.user.email,
        importRecord.cohort.label,
        password,
        importRecord.fileName,
        importRecord.createdAt.toISOString(),
      ]
        .map(csvCell)
        .join(","),
    );
  }

  return new NextResponse(lines.join("\r\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="credentials-${importRecord.cohort.label.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}.csv"`,
    },
  });
}
