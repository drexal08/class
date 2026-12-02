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
 * The handout an admin gives the class: student-specific sign-in details are
 * listed once per student, while shared passwords and roster states are
 * grouped on the companion notes sheet.
 *
 * The rows come from the import's roster snapshot, not from the live cohort
 * membership, so the file describes the import the admin clicked on. A
 * custom password is never stored anywhere — the browser sends it once at
 * commit time and the server forgets it — so the notes explain that rather
 * than inventing a password that would not work.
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
      streamRoster: true,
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
  const streamByCode = new Map<string, string>();
  if (Array.isArray(importRecord.streamRoster)) {
    for (const group of importRecord.streamRoster) {
      if (typeof group !== "object" || !group || typeof (group as { combination?: unknown }).combination !== "string" || !Array.isArray((group as { studentCodes?: unknown }).studentCodes)) continue;
      for (const code of (group as { studentCodes: unknown[] }).studentCodes) {
        if (typeof code === "string") streamByCode.set(code, (group as { combination: string }).combination);
      }
    }
  }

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
  ];
  studentsSheet.mergeCells("A1:C1");
  studentsSheet.getCell("A1").value = "STUDENT CREDENTIALS";
  studentsSheet.getCell("A1").font = { name: "Georgia", size: 16, bold: true, color: { argb: "FF1E293B" } };
  studentsSheet.getCell("A1").alignment = { vertical: "middle" };
  studentsSheet.getRow(1).height = 28;
  studentsSheet.mergeCells("A2:C2");
  studentsSheet.getCell("A2").value = `${importRecord.cohort.label}  •  ${importRecord.fileName}  •  Imported ${importRecord.createdAt.toLocaleDateString("en-GB")}`;
  studentsSheet.getCell("A2").font = { name: "Georgia", size: 10, color: { argb: "FF475569" } };
  studentsSheet.mergeCells("A3:C3");
  studentsSheet.getCell("A3").value = policy === "DEFAULT"
    ? `SHARED INITIAL PASSWORD: ${defaultPassword}  •  Claim and membership states are grouped on the Shared notes sheet.`
    : "A custom password was used for this import, but its value is not retained. Claim and membership states are grouped on the Shared notes sheet.";
  studentsSheet.getCell("A3").font = { italic: true, size: 10, color: { argb: "FF334155" } };
  studentsSheet.getCell("A3").fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE7F6FB" } };
  const headerRow = studentsSheet.getRow(4);
  headerRow.values = ["Student code", "Student name", "Email / sign-in"];
  headerRow.height = 24;
  headerRow.eachCell((cell) => {
    cell.font = { name: "Georgia", bold: true, size: 10, color: { argb: "FF1E293B" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFDfe3ee".toUpperCase() } };
    cell.alignment = { vertical: "middle", wrapText: true };
    cell.border = { bottom: { style: "medium", color: { argb: "FF1E293B" } } };
  });
  const sharedGroups = new Map<string, { field: string; value: string; students: string[] }>();
  const addSharedValue = (field: string, value: string, student: string) => {
    const key = `${field}\u0000${value}`;
    const group = sharedGroups.get(key) ?? { field, value, students: [] };
    group.students.push(student);
    sharedGroups.set(key, group);
  };

  for (const code of roster) {
    const member = memberByCode.get(code);

    if (!member) {
      const student = `${code} — Name unavailable`;
      studentsSheet.addRow({ code, name: "", email: "" });
      addSharedValue("Claim status", "UNCLAIMED", student);
      addSharedValue("Membership status", "MISSING", student);
      addSharedValue("Stream", streamByCode.get(code) ?? "Not recorded for this import", student);
      addSharedValue("Account", "No LMS account was found for this code", student);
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
    const student = `${code} — ${member.user.displayName ?? "Name unavailable"}`;
    studentsSheet.addRow({ code, name: member.user.displayName, email: member.user.email });
    addSharedValue("Password", passwordGroup, student);
    addSharedValue("Claim status", claimStatus, student);
    addSharedValue("Membership status", member.status, student);
    addSharedValue("Stream", streamByCode.get(code) ?? "Not recorded for this import", student);
  }

  studentsSheet.autoFilter = { from: "A4", to: `C${Math.max(4, studentsSheet.rowCount)}` };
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
    { header: "Variable", key: "field", width: 24 },
    { header: "Shared value", key: "value", width: 48 },
    { header: "Students this applies to", key: "students", width: 78 },
  ];
  notesSheet.mergeCells("A1:C1");
  notesSheet.getCell("A1").value = "SHARED CREDENTIAL NOTES";
  notesSheet.getCell("A1").font = { name: "Georgia", size: 16, bold: true, color: { argb: "FF1E293B" } };
  notesSheet.getRow(1).height = 28;
  notesSheet.mergeCells("A2:C2");
  notesSheet.getCell("A2").value = "Passwords, claim states and membership states are shown once per group with the matching students listed beside them.";
  notesSheet.getCell("A2").font = { italic: true, size: 10, color: { argb: "FF334155" } };
  notesSheet.getCell("A2").fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE7F6FB" } };
  notesSheet.getRow(4).values = ["Variable", "Shared value", "Students this applies to"];
  notesSheet.getRow(4).height = 24;
  notesSheet.getRow(4).eachCell((cell) => {
    cell.font = { name: "Georgia", bold: true, size: 10, color: { argb: "FF1E293B" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFDfe3ee".toUpperCase() } };
    cell.border = { bottom: { style: "medium", color: { argb: "FF1E293B" } } };
  });
  for (const group of sharedGroups.values()) {
    group.students.forEach((student, index) => {
      const row = notesSheet.addRow({
        field: index === 0 ? group.field : "",
        value: index === 0 ? group.value : "",
        students: student,
      });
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
