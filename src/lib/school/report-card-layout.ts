import type { ReportSubject } from "./report-card";

export const REPORT_TABLE_COLUMN_WIDTHS = [
  187.68, 36.12, 36.12, 36, 36.12, 36.12, 36, 36.12, 57.78, 57.78, 57.66,
  36.18, 72.12,
];

export const REPORT_TABLE_COLUMN_TEMPLATE = REPORT_TABLE_COLUMN_WIDTHS
  .map((width) => String(width) + "pt")
  .join(" ");

export const REPORT_TABLE_ROW_HEIGHTS = {
  header: 22.32,
  group: 12.12,
  subject: 12.24,
  subjectLine: 10.2,
  subjectSafety: 1.5,
  total: 12.12,
  average: 12.36,
  position: 12.12,
} as const;

type SubjectRowLayout = {
  nameLines: string[];
  teacherLines: string[];
  height: number;
};

export type ReportCardTableLayout = {
  subjectRows: SubjectRowLayout[];
  expandedBy: number;
  bottom: number;
};

/** Wrap labels conservatively so font substitution cannot clip a printed row. */
function wrapSubjectLabel(value: string, width: number): string[] {
  const text = value.replace(/\s+/g, " ").trim();
  if (!text) return [""];
  const glyphWidth = (character: string) => {
    if (/\s/.test(character)) return 0.3;
    if (/[ilI.,:;!|]/.test(character)) return 0.32;
    if (/[MW@%&]/.test(character)) return 0.88;
    if (/[A-Z0-9]/.test(character)) return 0.66;
    if ("()[]{}".includes(character)) return 0.38;
    return 0.54;
  };
  const limit = width / (8.5 * 1.08);
  const lines: string[] = [];
  let line = "";
  let measured = 0;
  for (const character of text) {
    const next = glyphWidth(character);
    if (line && measured + next > limit) {
      lines.push(line.trimEnd());
      line = "";
      measured = 0;
    }
    line += character;
    measured += next;
  }
  if (line) lines.push(line.trimEnd());
  return lines.length ? lines : [""];
}

export function layoutReportCardTable(
  subjects: ReportSubject[],
  geometry: { top: number; inset: number; rule: number },
): ReportCardTableLayout {
  const subjectRows = subjects.map((subject) => {
    const nameLines = wrapSubjectLabel(
      subject.name,
      REPORT_TABLE_COLUMN_WIDTHS[0] - 5.45,
    );
    const teacherLines = wrapSubjectLabel(
      subject.teacher,
      REPORT_TABLE_COLUMN_WIDTHS[12] - 4.1,
    );
    const lineCount = Math.max(nameLines.length, teacherLines.length);
    return {
      nameLines,
      teacherLines,
      height: Math.max(
        REPORT_TABLE_ROW_HEIGHTS.subject,
        lineCount * REPORT_TABLE_ROW_HEIGHTS.subjectLine +
          REPORT_TABLE_ROW_HEIGHTS.subjectSafety,
      ),
    };
  });

  let previousGroup = "";
  let rowsHeight =
    REPORT_TABLE_ROW_HEIGHTS.header +
    REPORT_TABLE_ROW_HEIGHTS.total +
    REPORT_TABLE_ROW_HEIGHTS.average +
    REPORT_TABLE_ROW_HEIGHTS.position;
  let rowCount = 4;
  let expandedBy = 0;
  for (const [index, subject] of subjects.entries()) {
    const row = subjectRows[index];
    if (subject.group !== previousGroup) {
      rowsHeight += REPORT_TABLE_ROW_HEIGHTS.group;
      rowCount += 1;
      previousGroup = subject.group;
    }
    rowsHeight += row.height;
    rowCount += 1;
    expandedBy += row.height - REPORT_TABLE_ROW_HEIGHTS.subject;
  }

  const bottom =
    geometry.top + geometry.inset * 2 + rowsHeight + rowCount * geometry.rule;
  return { subjectRows, expandedBy, bottom };
}
