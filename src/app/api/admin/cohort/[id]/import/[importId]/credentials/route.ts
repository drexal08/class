import { NextResponse } from "next/server";
import ExcelJS from "exceljs";

import { prisma } from "@/lib/prisma";
import { requireCohortManager } from "@/lib/sdms/access";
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

  const workbook = new ExcelJS.Workbook();
  workbook.creator = "LMS Core";
  workbook.created = new Date();
  const studentsSheet = workbook.addWorksheet("Students", {
    views: [{ state: "frozen", ySplit: 4 }],
    pageSetup: { orientation: "landscape", fitToPage: true, fitToWidth: 1 },
  });
  studentsSheet.columns = [
    { header: "Student code", key: "code", width: 20 },
    { header: "Student name", key: "name", width: 32 },
    { header: "Email / sign-in", key: "email", width: 38 },
    { header: "Claim status", key: "claim", width: 18 },
    { header: "Membership", key: "membership", width: 18 },
  ];
  studentsSheet.mergeCells("A1:E1");
  studentsSheet.getCell("A1").value = "STUDENT CREDENTIALS";
  studentsSheet.getCell("A1").font = { name: "Georgia", size: 16, bold: true, color: { argb: "FF1E293B" } };
  studentsSheet.getCell("A1").alignment = { vertical: "middle" };
  studentsSheet.getRow(1).height = 28;
  studentsSheet.mergeCells("A2:E2");
  studentsSheet.getCell("A2").value = `${importRecord.cohort.label}  •  ${importRecord.fileName}  •  Imported ${importRecord.createdAt.toLocaleDateString("en-GB")}`;
  studentsSheet.getCell("A2").font = { name: "Georgia", size: 10, color: { argb: "FF475569" } };
  studentsSheet.mergeCells("A3:E3");
  studentsSheet.getCell("A3").value = "Password instructions and other shared values are listed once on the Shared notes sheet.";
  studentsSheet.getCell("A3").font = { italic: true, size: 10, color: { argb: "FF334155" } };
  studentsSheet.getCell("A3").fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE7F6FB" } };
  const headerRow = studentsSheet.getRow(4);
  headerRow.values = ["Student code", "Student name", "Email / sign-in", "Claim status", "Membership"];
  headerRow.height = 24;
  headerRow.eachCell((cell) => {
    cell.font = { name: "Georgia", bold: true, size: 10, color: { argb: "FF1E293B" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFDfe3ee".toUpperCase() } };
    cell.alignment = { vertical: "middle", wrapText: true };
    cell.border = { bottom: { style: "medium", color: { argb: "FF1E293B" } } };
  });
  const sharedGroups = new Map<string, string[]>();

  for (const code of roster) {
    const member = memberByCode.get(code);

    if (!member) {
      studentsSheet.addRow({ code, name: "", email: "", claim: "UNCLAIMED", membership: "MISSING" });
      sharedGroups.set("No active LMS account yet", [...(sharedGroups.get("No active LMS account yet") ?? []), code]);
      continue;
    }

    const claimStatus: ClaimStatus = disputedMemberIds.has(member.id)
      ? "DISPUTED"
      : member.claimedAt
        ? "CLAIMED"
        : "UNCLAIMED";

    const passwordGroup =
      policy === "CUSTOM"
        ? "Custom password (set at import; value is not stored)"
        : member.user.passwordOverridden
          ? "Password changed by student"
          : `Initial password: ${defaultPassword}`;
    studentsSheet.addRow({ code, name: member.user.displayName, email: member.user.email, claim: claimStatus, membership: member.status });
    sharedGroups.set(passwordGroup, [...(sharedGroups.get(passwordGroup) ?? []), `${code} — ${member.user.displayName ?? "Name unavailable"}`]);
  }

  studentsSheet.autoFilter = { from: "A4", to: `E${Math.max(4, studentsSheet.rowCount)}` };
  for (let row = 5; row <= studentsSheet.rowCount; row += 1) {
    const dataRow = studentsSheet.getRow(row);
    dataRow.eachCell((cell) => {
      cell.font = { name: "Georgia", size: 10, color: { argb: "FF1E293B" } };
      cell.alignment = { vertical: "middle", wrapText: true };
      cell.border = { bottom: { style: "thin", color: { argb: "FFD1D5DB" } } };
      if (row % 2 === 0) cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF8FAFC" } };
    });
  }

  const notesSheet = workbook.addWorksheet("Shared notes", {
    views: [{ state: "frozen", ySplit: 4 }],
    pageSetup: { orientation: "landscape", fitToPage: true, fitToWidth: 1 },
  });
  notesSheet.columns = [
    { header: "Shared value", key: "value", width: 48 },
    { header: "Students this applies to", key: "students", width: 78 },
  ];
  notesSheet.mergeCells("A1:B1");
  notesSheet.getCell("A1").value = "SHARED CREDENTIAL NOTES";
  notesSheet.getCell("A1").font = { name: "Georgia", size: 16, bold: true, color: { argb: "FF1E293B" } };
  notesSheet.getRow(1).height = 28;
  notesSheet.mergeCells("A2:B2");
  notesSheet.getCell("A2").value = "Each shared value is shown once; the matching students are grouped beside it.";
  notesSheet.getCell("A2").font = { italic: true, size: 10, color: { argb: "FF334155" } };
  notesSheet.getCell("A2").fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE7F6FB" } };
  notesSheet.getRow(4).values = ["Shared value", "Students this applies to"];
  notesSheet.getRow(4).height = 24;
  notesSheet.getRow(4).eachCell((cell) => {
    cell.font = { name: "Georgia", bold: true, size: 10, color: { argb: "FF1E293B" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFDfe3ee".toUpperCase() } };
    cell.border = { bottom: { style: "medium", color: { argb: "FF1E293B" } } };
  });
  for (const [value, names] of sharedGroups) {
    names.forEach((student, index) => {
      const row = notesSheet.addRow({ value: index === 0 ? value : "", students: student });
      row.height = 20;
      row.eachCell((cell) => {
        cell.font = { name: "Georgia", size: 10, color: { argb: "FF1E293B" } };
        cell.alignment = { vertical: "top", wrapText: true };
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE7F6FB" } };
        cell.border = { bottom: { style: "thin", color: { argb: "FFD1D5DB" } } };
      });
    });
  }

  const buffer = await workbook.xlsx.writeBuffer();
  const fileLabel = importRecord.cohort.label.replace(/[^a-z0-9]+/gi, "-").toLowerCase();

  return new NextResponse(buffer, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="credentials-${fileLabel}.xlsx"`,
    },
  });
}
