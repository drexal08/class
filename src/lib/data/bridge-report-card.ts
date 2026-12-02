import "server-only";

import { prisma } from "@/lib/prisma";
import { LEVELS, subjectsFor, type Level } from "@/lib/bridge/combinations";
import {
  columnAverage,
  TARGET_COLUMNS,
  type SubjectTargets,
} from "@/lib/bridge/target-table";
import {
  buildReportCard,
  readReportCardSettings,
  REPORT_COLUMNS,
  subjectAverage,
  type ReportCard,
  type ReportSubject,
} from "@/lib/school/report-card";
import { getReportCardSettings, schoolIdForStudent } from "@/lib/data/report-card";

/**
 * The CLA Bridge's own report card.
 *
 * This is the sheet a student peeks at from the bridge: the same drawing the
 * school prints, filled with what the student has entered so far. It is not
 * an official report — the marks live in the gradebook, and only the school
 * can sign a report card — so the sheet says so at the foot.
 */

/** The mark of a subject, as the bridge keeps it. */
function markOf(value: unknown): number | null {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const mark = Number(value);
  if (!Number.isFinite(mark)) return null;
  return Math.round(Math.min(100, Math.max(0, mark)));
}

/**
 * The six assessment columns of a subject, worked out from the targets.
 *
 * The bridge keeps the targets as "got out of total" per row; the column is
 * the mean of those, scaled to the points the column is worth.
 */
function columnsOf(targets: SubjectTargets | undefined): Record<string, number | null> {
  const columns: Record<string, number | null> = {};
  for (const column of REPORT_COLUMNS) {
    const bridge = TARGET_COLUMNS.find((entry) => entry.key === column.key);
    columns[column.key] = bridge
      ? columnAverage(targets?.[bridge.key], bridge.max)
      : null;
  }
  return columns;
}

/** Whether a subject has anything to show at all. */
function hasAnything(
  mark: number | null,
  columns: Record<string, number | null>,
): boolean {
  if (mark !== null) return true;
  return Object.values(columns).some((value) => value !== null);
}

/** One student's report card, as the bridge sees it. */
export async function buildBridgeReportCard(
  studentId: string,
): Promise<ReportCard | null> {
  const estimate = await prisma.bridgeEstimate.findFirst({
    where: { userId: studentId },
    orderBy: { updatedAt: "desc" },
    select: {
      level: true,
      combinationCode: true,
      marks: true,
      targets: true,
    },
  });
  if (!estimate) return null;

  const level = estimate.level.toLowerCase() as Level;
  const combos = LEVELS[level]?.combos ?? [];
  const combo = combos.find((entry) => entry.code === estimate.combinationCode);
  if (!combo) return null;

  const marks = (estimate.marks ?? {}) as Record<string, unknown>;
  const targets = (estimate.targets ?? {}) as Record<string, SubjectTargets>;

  const core = new Set(combo.cores.map((name) => name.toLowerCase()));
  const subjects: ReportSubject[] = [];

  for (const subject of subjectsFor(level, combo)) {
    const mark = markOf(marks[subject.name]);
    const columns = columnsOf(targets[subject.name]);
    // A subject the student has not touched is left off the sheet.
    if (!hasAnything(mark, columns)) continue;

    subjects.push({
      name: subject.name,
      group: core.has(subject.name.toLowerCase())
        ? "Core subjects"
        : "Subsidiary",
      columns,
      credits: subject.weight,
      teacher: "",
      classAverage: null,
      // The bridge keeps one mark for the subject, so that is the average the
      // preview prints.
      average: mark ?? subjectAverage(columns),
    });
  }

  if (subjects.length === 0) return null;

  const user = await prisma.user.findUnique({
    where: { id: studentId },
    select: {
      displayName: true,
      email: true,
      studentCode: true,
      nameAsImported: true,
    },
  });
  if (!user) return null;

  const schoolId = await schoolIdForStudent(studentId);
  const settings = schoolId
    ? await getReportCardSettings(schoolId)
    : readReportCardSettings(null);

  const term = schoolId
    ? await prisma.term.findFirst({
        where: { schoolId, isActive: true },
        orderBy: { startsOn: "desc" },
        select: { name: true, academicYear: true },
      })
    : null;

  const levelLabel = LEVELS[level]?.label ?? estimate.level;

  return buildReportCard({
    settings,
    student: {
      name: user.displayName ?? user.nameAsImported ?? user.email,
      registrationNumber: user.studentCode ?? "—",
      className: levelLabel,
      year: term ? `${term.academicYear} - ${term.name.toUpperCase()}` : "—",
    },
    term: {
      name: term?.name ?? "Term",
      academicYear: term?.academicYear ?? "",
      label: term ? `${term.academicYear} - ${term.name.toUpperCase()}` : "—",
    },
    subjects,
    // The preview is a reference copy: it says so at the foot of the sheet.
    showDraftNotice: true,
  });
}
