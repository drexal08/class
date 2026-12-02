import { NextResponse } from "next/server";

import { requireCohortManager } from "@/lib/sdms/access";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type ImportHistoryRow = {
  id: string;
  fileName: string;
  fileHash: string;
  importedById: string | null;
  rows: number;
  created: number;
  updated: number;
  skipped: number;
  warnings: unknown;
  errors: unknown;
  streamRoster: unknown;
  passwordPolicy: string;
  createdAt: Date;
};

type ImporterRow = {
  id: string;
  displayName: string | null;
  email: string;
};

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id: cohortId } = await params;
  await requireCohortManager(cohortId);

  const imports = (await prisma.cohortImport.findMany({
    where: { cohortId },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      fileName: true,
      fileHash: true,
      importedById: true,
      rows: true,
      created: true,
      updated: true,
      skipped: true,
      warnings: true,
      errors: true,
      streamRoster: true,
      passwordPolicy: true,
      createdAt: true,
    },
  })) as ImportHistoryRow[];

  // `importedById` is a plain column rather than a relation, so the names are
  // resolved with one extra query instead of a join.
  const importerIds = [
    ...new Set(
      imports
        .map((item) => item.importedById)
        .filter((id): id is string => Boolean(id)),
    ),
  ];
  const importers = importerIds.length
    ? ((await prisma.user.findMany({
        where: { id: { in: importerIds } },
        select: { id: true, displayName: true, email: true },
      })) as ImporterRow[])
    : [];
  const importerById = new Map<string, ImporterRow>(
    importers.map((user) => [user.id, user]),
  );
  const allStudentCodes = [...new Set(imports.flatMap((item) =>
    Array.isArray(item.streamRoster)
      ? item.streamRoster.flatMap((group) =>
          typeof group === "object" && group !== null && Array.isArray((group as { studentCodes?: unknown }).studentCodes)
            ? (group as { studentCodes: unknown[] }).studentCodes.filter((code): code is string => typeof code === "string")
            : [],
        )
      : [],
  ))];
  const rosterUsers = (allStudentCodes.length
    ? await prisma.user.findMany({
        where: { studentCode: { in: allStudentCodes } },
        select: { studentCode: true, displayName: true, nameAsImported: true },
      })
    : []) as Array<{ studentCode: string | null; displayName: string | null; nameAsImported: string | null }>;
  const studentByCode = new Map(rosterUsers.map((user) => [
    user.studentCode,
    user.displayName ?? user.nameAsImported ?? user.studentCode ?? "Unnamed student",
  ]));

  return NextResponse.json(
    imports.map((item) => ({
      id: item.id,
      fileName: item.fileName,
      fileHash: item.fileHash,
      rows: item.rows,
      created: item.created,
      updated: item.updated,
      skipped: item.skipped,
      passwordPolicy: item.passwordPolicy,
      createdAt: item.createdAt.toISOString(),
      warnings: Array.isArray(item.warnings)
        ? item.warnings.filter(
            (warning: unknown): warning is string => typeof warning === "string",
          )
        : [],
      // Per-row failures from the import that produced this snapshot.
      errors: Array.isArray(item.errors)
        ? item.errors.filter(
            (error: unknown): error is string => typeof error === "string",
          )
        : [],
      streamGroups: Array.isArray(item.streamRoster)
        ? item.streamRoster.filter((group): group is { combination: string; studentCodes: string[] } =>
            typeof group === "object" && group !== null &&
            typeof (group as { combination?: unknown }).combination === "string" &&
            Array.isArray((group as { studentCodes?: unknown }).studentCodes),
          ).map((group) => ({
            combination: group.combination,
            students: group.studentCodes.map((code) => ({
              code,
              name: studentByCode.get(code) ?? code,
            })),
          }))
        : [],
      importer: item.importedById
        ? (importerById.get(item.importedById) ?? null)
        : null,
    })),
  );
}
