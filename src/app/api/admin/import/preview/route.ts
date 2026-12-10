import { createHash, createHmac, randomBytes } from "node:crypto";
import { NextResponse } from "next/server";

import { AuthError } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { requireCohortManager, requireSchoolAdmin } from "@/lib/sdms/access";
import { computeSheetDiff } from "@/lib/sdms/import-diff";
import { currentImportReadiness } from "@/lib/sdms/import-readiness";
import { selectSheetsForCohort, groupSheetsByCohort, mergeSheetsByStream } from "@/lib/sdms/import-target";
import { studentAuthEmail } from "@/lib/sdms/import-normalization";
import { localStudentEmail } from "@/lib/sdms/local-identity";
import { sdmsSecret } from "@/lib/sdms/secret";
import { parseWorkbook, type ParsedCohortSheet, type WorkbookIssue, type WorkbookParseResult } from "@/lib/sdms/workbook-parser";

const MAX_FILE_SIZE = 8 * 1024 * 1024;
const PREVIEW_TTL_MINUTES = 30;
const MIN_OVERRIDE_PASSWORD = 6;

function hashToken(token: string): string {
  return createHmac("sha256", sdmsSecret()).update(token).digest("hex");
}

function generateToken(): string {
  return randomBytes(32).toString("hex");
}

/** Checks the uploaded file before it is parsed. */
function validateUpload(file: File): string | null {
  if (file.size === 0) return "That file is empty.";
  if (file.size > MAX_FILE_SIZE) return "Workbooks may be at most 8 MB.";
  if (!/\.xlsx$/i.test(file.name)) {
    return "Only .xlsx workbooks are supported. Save the file as .xlsx first.";
  }
  return null;
}

/**
 * Resolves who is importing and what they may touch.
 *
 * The cohort page is the common entry point and is usable by the cohort's
 * teachers; a school-wide import is restricted to school admins.
 */
type ImportTarget =
  | { ok: false; error: string }
  | {
      ok: true;
      schoolId: string;
      cohortLabel: string | null;
      actorId: string;
    };

async function resolveImportTarget(
  cohortId: string | null,
  requestedSchoolId: string | null,
): Promise<ImportTarget> {
  if (cohortId) {
    const access = await requireCohortManager(cohortId);
    return {
      ok: true,
      schoolId: access.cohort.schoolId,
      cohortLabel: access.cohort.label,
      actorId: access.user.id,
    };
  }
  if (!requestedSchoolId) {
    return { ok: false, error: "Choose a school before importing." };
  }
  const access = await requireSchoolAdmin(requestedSchoolId);
  return {
    ok: true,
    schoolId: access.school.id,
    cohortLabel: null,
    actorId: access.user.id,
  };
}

/** Parses the uploaded workbook and returns the sheets this import covers. */
async function readWorkbook(
  file: File,
  cohortLabel: string | null,
): Promise<
  | { ok: false; error: string }
  | {
      ok: true;
      sheets: ParsedCohortSheet[];
      warnings: WorkbookIssue[];
      fileHash: string;
    }
> {
  const buffer = Buffer.from(await file.arrayBuffer());

  let parsed: WorkbookParseResult;
  try {
    parsed = await parseWorkbook(buffer, file.name, {
      importYear: new Date().getFullYear(),
    });
  } catch (error) {
    const message =
      error instanceof Error && error.message.startsWith("Workbooks may")
        ? error.message
        : "That file could not be read as an .xlsx workbook.";
    return { ok: false, error: message };
  }

  if (parsed.errors.length > 0) {
    return {
      ok: false,
      error: parsed.errors[0]?.message ?? "The workbook has errors.",
    };
  }

  let sheets = parsed.sheets;
  if (cohortLabel) {
    const selection = selectSheetsForCohort(parsed.sheets, cohortLabel);
    if (selection.error || !selection.sheets) {
      return {
        ok: false,
        error: selection.error ?? "The workbook has no usable sheet.",
      };
    }
    sheets = selection.sheets;
  }

  if (sheets.length === 0) {
    return { ok: false, error: "The workbook contains no student sheets." };
  }

  const selectedNames = new Set(sheets.map((sheet) => sheet.sheetName));

  // Two tabs of the same stream are one roster. Merging them before the diff
  // and the commit keeps the second tab's students from looking like
  // absentees when the first tab is imported.
  sheets = mergeSheetsByStream(sheets);

  return {
    ok: true,
    sheets,
    warnings: parsed.warnings.filter((warning) => selectedNames.has(warning.sheetName)),
    fileHash: createHash("sha256").update(buffer).digest("hex"),
  };
}

export const runtime = "nodejs";
/** The sheet summary the admin sees in the preview panel. */
function describeSheets(sheets: ParsedCohortSheet[]) {
  return sheets.map((sheet) => ({
    sheetName: sheet.sheetName,
    label: sheet.label,
    rows: sheet.students.length,
    grade: sheet.grade,
    combination: sheet.combination,
    academicYear: sheet.academicYear.label,
    students: sheet.students.map((student) => ({
      code: student.code,
      name: student.displayName,
      combination: sheet.combination,
    })),
  }));
}

/** The override password is never stored; the browser resends it at commit. */
async function storePreview(input: {
  schoolId: string;
  actorId: string;
  cohortId: string | null;
  fileName: string;
  fileHash: string;
  sheets: ParsedCohortSheet[];
  warnings: WorkbookIssue[];
  totalRows: number;
  hasOverride: boolean;
}): Promise<{ token: string; commitKey: string; expiresAt: Date }> {
  const token = generateToken();
  const commitKey = generateToken();
  const expiresAt = new Date(Date.now() + PREVIEW_TTL_MINUTES * 60 * 1000);

  await prisma.importPreview.create({
    data: {
      schoolId: input.schoolId,
      createdById: input.actorId,
      tokenHash: hashToken(token),
      commitKey: hashToken(commitKey),
      fileName: input.fileName,
      fileHash: input.fileHash,
      payload: {
        cohortId: input.cohortId,
        sheets: input.sheets,
        warnings: input.warnings,
        totalRows: input.totalRows,
        passwordPolicies: input.sheets.map((sheet) => ({
          sheetName: sheet.sheetName,
          passwordPolicy: input.hasOverride ? "CUSTOM" : "DEFAULT",
          passwordSeedYear: sheet.academicYear.startYear,
        })),
      },
      expiresAt,
    },
  });

  return { token, commitKey, expiresAt };
}

/** The diff is computed against the live database before anything is written. */
async function computeDiffs(
  schoolId: string,
  sheets: ParsedCohortSheet[],
) {
  const readiness = await currentImportReadiness();
  const domain = process.env.NEXT_PUBLIC_STUDENT_EMAIL_DOMAIN;
  const emailFor =
    readiness.mode === "firebase" && domain
      ? (code: string) => studentAuthEmail(code, domain)
      : (code: string) => localStudentEmail(code);
  const diffs = [];
  // A class is written as one sheet per stream, so the students of the whole
  // class are known before the sheets are compared: a student who moved to
  // another stream is not a student who left the class.
  for (const group of groupSheetsByCohort(sheets)) {
    const classCodes = new Set(
      group.flatMap((sheet) => sheet.students.map((student) => student.code)),
    );
    for (const sheet of group) {
      diffs.push(await computeSheetDiff(schoolId, sheet, emailFor, classCodes));
    }
  }
  return { readiness, diffs };
}

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const formData = await request.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Choose an .xlsx workbook to import." }, { status: 400 });
    }
    const uploadProblem = validateUpload(file);
    if (uploadProblem) {
      return NextResponse.json({ error: uploadProblem }, { status: 400 });
    }

    const cohortId = formData.get("cohortId")?.toString() || null;
    const requestedSchoolId = formData.get("schoolId")?.toString() || null;

    const target = await resolveImportTarget(cohortId, requestedSchoolId);
    if (!target.ok) {
      return NextResponse.json({ error: target.error }, { status: 400 });
    }
    const { schoolId, cohortLabel, actorId } = target;

    const overridePassword = formData.get("overridePassword")?.toString() || undefined;
    if (overridePassword && overridePassword.length < MIN_OVERRIDE_PASSWORD) {
      return NextResponse.json(
        { error: `The cohort password must be at least ${MIN_OVERRIDE_PASSWORD} characters.` },
        { status: 400 },
      );
    }

    const workbook = await readWorkbook(file, cohortLabel);
    if (!workbook.ok) {
      return NextResponse.json({ error: workbook.error }, { status: 400 });
    }
    const { sheets, warnings, fileHash } = workbook;

    const totalRows = sheets.reduce((sum, sheet) => sum + sheet.students.length, 0);
    if (totalRows === 0) {
      return NextResponse.json(
        { error: "No student rows were found in the selected sheet." },
        { status: 400 },
      );
    }

    const { readiness, diffs } = await computeDiffs(schoolId, sheets);

    const { token, commitKey, expiresAt } = await storePreview({
      schoolId,
      actorId,
      cohortId,
      fileName: file.name,
      fileHash,
      sheets,
      warnings,
      totalRows,
      hasOverride: Boolean(overridePassword),
    });

    return NextResponse.json({
      token,
      commitKey,
      expiresAt: expiresAt.toISOString(),
      readiness,
      preview: {
        cohortLabel,
        totalRows,
        sheets: describeSheets(sheets),
        warnings,
        diffs,
      },
    });
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: 403 });
    }
    console.error("[import-preview] Error:", error);
    return NextResponse.json(
      { error: "The workbook could not be processed. Please try again." },
      { status: 500 },
    );
  }
}
