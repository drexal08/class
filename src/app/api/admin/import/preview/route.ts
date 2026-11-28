import { createHash, createHmac, randomBytes } from "node:crypto";
import { NextResponse } from "next/server";

import { ClaimRequiredError } from "@/lib/auth/claim";
import { AuthError } from "@/lib/auth/guards";
import { isDevAuthEnabled } from "@/lib/env";
import { getAdminAuth } from "@/lib/firebase/admin";
import { prisma } from "@/lib/prisma";
import { requireCohortManager, requireSchoolAdmin } from "@/lib/sdms/access";
import { importReadiness, selectSheetForCohort } from "@/lib/sdms/import-target";
import { sdmsSecret } from "@/lib/sdms/secret";
import { parseWorkbook } from "@/lib/sdms/workbook-parser";

const MAX_FILE_SIZE = 8 * 1024 * 1024;
const PREVIEW_TTL_MINUTES = 30;
const MIN_OVERRIDE_PASSWORD = 6;

function hashToken(token: string): string {
  return createHmac("sha256", sdmsSecret()).update(token).digest("hex");
}

function generateToken(): string {
  return randomBytes(32).toString("hex");
}

async function currentReadiness() {
  const adminAuth = await getAdminAuth();
  return importReadiness({
    firebaseAdmin: Boolean(adminAuth),
    studentEmailDomain: Boolean(process.env.NEXT_PUBLIC_STUDENT_EMAIL_DOMAIN),
    devAuth: isDevAuthEnabled(),
  });
}

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const formData = await request.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Choose an .xlsx workbook to import." }, { status: 400 });
    }
    if (file.size === 0) {
      return NextResponse.json({ error: "That file is empty." }, { status: 400 });
    }
    if (file.size > MAX_FILE_SIZE) {
      return NextResponse.json(
        { error: "Workbooks may be at most 8 MB." },
        { status: 400 },
      );
    }
    if (!/\.xlsx$/i.test(file.name)) {
      return NextResponse.json(
        { error: "Only .xlsx workbooks are supported. Save the file as .xlsx first." },
        { status: 400 },
      );
    }

    const cohortId = formData.get("cohortId")?.toString() || null;
    const requestedSchoolId = formData.get("schoolId")?.toString() || null;

    // The cohort page is the common entry point and is usable by the cohort's
    // teachers; a school-wide import is restricted to school admins.
    let schoolId: string;
    let cohortLabel: string | null = null;
    let actorId: string;
    if (cohortId) {
      const access = await requireCohortManager(cohortId);
      schoolId = access.cohort.schoolId;
      cohortLabel = access.cohort.label;
      actorId = access.user.id;
    } else {
      if (!requestedSchoolId) {
        return NextResponse.json({ error: "Choose a school before importing." }, { status: 400 });
      }
      const access = await requireSchoolAdmin(requestedSchoolId);
      schoolId = access.school.id;
      actorId = access.user.id;
    }

    const overridePassword = formData.get("overridePassword")?.toString() || undefined;
    if (overridePassword && overridePassword.length < MIN_OVERRIDE_PASSWORD) {
      return NextResponse.json(
        { error: `The cohort password must be at least ${MIN_OVERRIDE_PASSWORD} characters.` },
        { status: 400 },
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());

    let parsed;
    try {
      parsed = await parseWorkbook(buffer, file.name, {
        importYear: new Date().getFullYear(),
      });
    } catch (error) {
      const message =
        error instanceof Error && error.message.startsWith("Workbooks may")
          ? error.message
          : "That file could not be read as an .xlsx workbook.";
      return NextResponse.json({ error: message }, { status: 400 });
    }

    if (parsed.errors.length > 0) {
      return NextResponse.json(
        {
          error: parsed.errors[0]?.message ?? "The workbook has errors.",
          errors: parsed.errors,
          warnings: parsed.warnings,
        },
        { status: 400 },
      );
    }

    let sheets = parsed.sheets;
    if (cohortLabel) {
      const selection = selectSheetForCohort(parsed.sheets, cohortLabel);
      if (selection.error || !selection.sheet) {
        const message = selection.error ?? "The workbook has no usable sheet.";
        return NextResponse.json(
          { error: message, errors: [{ message }] },
          { status: 400 },
        );
      }
      sheets = [selection.sheet];
    }

    if (sheets.length === 0) {
      return NextResponse.json(
        { error: "The workbook contains no student sheets." },
        { status: 400 },
      );
    }

    const totalRows = sheets.reduce((sum, sheet) => sum + sheet.students.length, 0);
    if (totalRows === 0) {
      return NextResponse.json(
        { error: "No student rows were found in the selected sheet." },
        { status: 400 },
      );
    }

    const selectedNames = new Set(sheets.map((sheet) => sheet.sheetName));
    const warnings = parsed.warnings.filter((warning) => selectedNames.has(warning.sheetName));

    const token = generateToken();
    const commitKey = generateToken();
    const expiresAt = new Date(Date.now() + PREVIEW_TTL_MINUTES * 60 * 1000);

    await prisma.importPreview.create({
      data: {
        schoolId,
        createdById: actorId,
        tokenHash: hashToken(token),
        commitKey: hashToken(commitKey),
        fileName: file.name,
        fileHash: createHash("sha256").update(buffer).digest("hex"),
        payload: {
          cohortId,
          sheets,
          warnings,
          totalRows,
          // The override password itself is never stored: the browser sends it
          // again at commit time, so a database leak cannot reveal it.
          passwordPolicies: sheets.map((sheet) => ({
            sheetName: sheet.sheetName,
            passwordPolicy: overridePassword ? "CUSTOM" : "DEFAULT",
            passwordSeedYear: sheet.academicYear.startYear,
          })),
        },
        expiresAt,
      },
    });

    return NextResponse.json({
      token,
      commitKey,
      expiresAt: expiresAt.toISOString(),
      readiness: currentReadiness(),
      preview: {
        cohortLabel,
        totalRows,
        sheets: sheets.map((sheet) => ({
          sheetName: sheet.sheetName,
          label: sheet.label,
          rows: sheet.students.length,
          grade: sheet.grade,
          combination: sheet.combination,
          academicYear: sheet.academicYear.label,
        })),
        warnings,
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
