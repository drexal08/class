import { createHmac } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";

import { ClaimRequiredError } from "@/lib/auth/claim";
import { AuthError, requireUser } from "@/lib/auth/guards";
import { getAdminAuth } from "@/lib/firebase/admin";
import { prisma } from "@/lib/prisma";
import { requireCohortManager, requireSchoolAdmin } from "@/lib/sdms/access";
import { currentImportReadiness } from "@/lib/sdms/import-readiness";
import { studentAuthEmail } from "@/lib/sdms/import-normalization";
import { importCohort } from "@/lib/sdms/import-sheet";
import {
  assignStudentsToStreams,
  groupSheetsByCohort,
  mergeSheetsByStream,
  type StudentStreamAssignment,
} from "@/lib/sdms/import-target";
import { sdmsSecret } from "@/lib/sdms/secret";
import type { ParsedCohortSheet, WorkbookIssue } from "@/lib/sdms/workbook-parser";

const commitSchema = z.object({
  token: z.string().min(1),
  commitKey: z.string().min(1),
  overridePassword: z.string().min(6).optional(),
  /**
   * The sheet names the admin confirmed hold the complete roster for their
   * cohort. A student missing from a confirmed sheet leaves the cohort.
   */
  completeRosterSheets: z.array(z.string()).optional(),
  assignments: z
    .array(
      z.object({
        code: z.string().min(1).max(64),
        combination: z.string().trim().min(1).max(120),
      }),
    )
    .max(2_000)
    .optional(),
});

type ImportPayload = {
  cohortId: string | null;
  sheets: ParsedCohortSheet[];
  warnings: WorkbookIssue[];
  totalRows: number;
  passwordPolicies: Array<{
    sheetName: string;
    passwordPolicy: "DEFAULT" | "CUSTOM";
    passwordSeedYear: number;
  }>;
};

type Counters = { created: number; updated: number; skipped: number };

function hashToken(token: string): string {
  return createHmac("sha256", sdmsSecret()).update(token).digest("hex");
}

/** Everything a commit needs, once the request has been authorised. */
type CommitContext = {
  user: Awaited<ReturnType<typeof requireUser>>;
  preview: { id: string; schoolId: string; fileName: string; fileHash: string };
  payload: ImportPayload;
  adminAuth: Awaited<ReturnType<typeof getAdminAuth>>;
  domain: string | undefined;
  readiness: Awaited<ReturnType<typeof currentImportReadiness>>;
  overridePassword: string | undefined;
  confirmedComplete: Set<string>;
};

/**
 * Validates the request and checks that the admin may run this import.
 *
 * Everything that can refuse the import before any write happens is decided
 * here, so a rejected commit never leaves a half-written roster behind.
 */
async function prepareCommit(
  user: Awaited<ReturnType<typeof requireUser>>,
  body: unknown,
): Promise<
  | { ok: false; response: NextResponse }
  | { ok: true; context: CommitContext }
> {
  const parsedBody = commitSchema.safeParse(body);
  if (!parsedBody.success) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: parsedBody.error.issues[0]?.message ?? "Invalid request" },
        { status: 400 },
      ),
    };
  }

  const {
    token,
    commitKey,
    overridePassword,
    completeRosterSheets,
    assignments,
  } = parsedBody.data;

  const preview = await prisma.importPreview.findFirst({
    where: {
      tokenHash: hashToken(token),
      commitKey: hashToken(commitKey),
      expiresAt: { gt: new Date() },
      committedAt: null,
    },
  });
  if (!preview) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "This preview has expired or was already imported. Upload the workbook again." },
        { status: 404 },
      ),
    };
  }

  const payload = preview.payload as ImportPayload;
  if (!Array.isArray(payload.sheets) || payload.sheets.length === 0) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "This preview is incomplete. Upload again." },
        { status: 400 },
      ),
    };
  }
  const streamAssignments = assignStudentsToStreams(
    mergeSheetsByStream(payload.sheets),
    (assignments ?? []) as StudentStreamAssignment[],
  );
  if (streamAssignments.error || !streamAssignments.sheets) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: streamAssignments.error ?? "The stream choices are invalid." },
        { status: 400 },
      ),
    };
  }

  // The admin who previewed the workbook must still be allowed to commit it.
  if (payload.cohortId) {
    const access = await requireCohortManager(payload.cohortId);
    if (access.cohort.schoolId !== preview.schoolId) {
      return {
        ok: false,
        response: NextResponse.json(
          { error: "This preview belongs to another school." },
          { status: 403 },
        ),
      };
    }
  } else {
    await requireSchoolAdmin(preview.schoolId);
  }

  const adminAuth = await getAdminAuth();
  const domain = process.env.NEXT_PUBLIC_STUDENT_EMAIL_DOMAIN;
  const readiness = await currentImportReadiness();
  if (!readiness.canCreateAccounts) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: readiness.message ?? "Student accounts cannot be created on this deployment." },
        { status: 503 },
      ),
    };
  }
  if (readiness.mode === "firebase" && domain) {
    try {
      studentAuthEmail("ABC123", domain);
    } catch {
      return {
        ok: false,
        response: NextResponse.json(
          { error: "NEXT_PUBLIC_STUDENT_EMAIL_DOMAIN is not a valid email domain." },
          { status: 503 },
        ),
      };
    }
  }

  return {
    ok: true,
    context: {
      user,
      preview: {
        id: preview.id,
        schoolId: preview.schoolId,
        fileName: preview.fileName,
        fileHash: preview.fileHash,
      },
      payload: { ...payload, sheets: streamAssignments.sheets },
      adminAuth,
      domain,
      readiness,
      overridePassword,
      confirmedComplete: new Set(completeRosterSheets ?? []),
    },
  };
}

/**
 * Runs the import for every sheet in the preview.
 *
 * The preview is claimed first so a double click cannot run the same import
 * twice. The claim is released if the import throws, and every write below is
 * an idempotent upsert, so a retry is safe.
 */
async function runImport(context: CommitContext): Promise<
  | { ok: false; status: number; error: string }
  | { ok: true; totals: Counters; absent: number; errors: string[] }
> {
  const {
    user,
    preview,
    payload,
    adminAuth,
    domain,
    readiness,
    overridePassword,
    confirmedComplete,
  } = context;

  const claim = await prisma.importPreview.updateMany({
    where: { id: preview.id, committedAt: null },
    data: { committedAt: new Date() },
  });
  if (claim.count === 0) {
    return { ok: false, status: 409, error: "This preview is already being imported." };
  }

  const totals: Counters = { created: 0, updated: 0, skipped: 0 };
  const errors: string[] = [];
  let absentTotal = 0;

  try {
    // The sheets of a class belong to one cohort, and each of them to one
    // stream inside it: S4 with MS1, MS2 and A&H is one class with three
    // classes in it, not three classes of its own.
    for (const group of groupSheetsByCohort(payload.sheets)) {
      const result = await importCohort(group, {
        schoolId: preview.schoolId,
        fileName: preview.fileName,
        fileHash: preview.fileHash,
        actorId: user.id,
        overridePassword,
        firebaseAuth: readiness.mode === "firebase" ? adminAuth : null,
        domain,
        confirmedComplete,
        warnings: payload.warnings ?? [],
      });

      totals.created += result.created;
      totals.updated += result.updated;
      totals.skipped += result.skipped;
      absentTotal += result.absent;
      errors.push(...result.errors);
    }

    await prisma.auditEvent.create({
      data: {
        schoolId: preview.schoolId,
        actorId: user.id,
        action: "COHORT_IMPORT_COMMITTED",
        targetType: "CohortImport",
        targetId: null,
        metadata: {
          file: preview.fileName,
          sheets: payload.sheets.length,
          totalCreated: totals.created,
          totalUpdated: totals.updated,
          totalSkipped: totals.skipped,
          completeRosterSheets: [...confirmedComplete],
          markedLeft: absentTotal,
        },
      },
    });
  } catch (error) {
    await prisma.importPreview.update({
      where: { id: preview.id },
      data: { committedAt: null },
    });
    throw error;
  }

  return { ok: true, totals, absent: absentTotal, errors };
}

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// A full roster is many database round trips. 60s is the maximum available on
// every Vercel plan, and Cloudflare Workers ignores the hint.
export const maxDuration = 60;

export async function POST(request: Request) {
  let user: Awaited<ReturnType<typeof requireUser>>;
  try {
    user = await requireUser();
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: 403 });
    }
    if (error instanceof ClaimRequiredError) {
      return NextResponse.json({ error: error.message }, { status: 401 });
    }
    throw error;
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  const prepared = await prepareCommit(user, body);
  if (!prepared.ok) return prepared.response;

  try {
    const result = await runImport(prepared.context);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json({
      ok: true,
      ...result.totals,
      absent: result.absent,
      errors: result.errors,
    });
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: 403 });
    }
    if (error instanceof ClaimRequiredError) {
      return NextResponse.json({ error: error.message }, { status: 401 });
    }
    console.error("[import-commit] Error:", error);
    return NextResponse.json(
      { error: "The import failed before it could finish. Please try again." },
      { status: 500 },
    );
  }
}
