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

/**
 * The template prints subject names at 8.5pt and teacher names at 7pt. The
 * teacher column is narrower in practice because of the smaller type, which is
 * why four of the seven reference rows wrap there and none wrap in the name
 * column.
 */
export const REPORT_TABLE_FONT_SIZES = {
  subject: 8.5,
  teacher: 7,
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

/** The top edge of the grading scale, measured from the page. */
export const REPORT_SCALE_TOP = 433.8;
/** The smallest gap the printed sheet keeps between the table and the scale. */
export const REPORT_SCALE_CLEARANCE = 4.36;
/** Baseline of the next-term note, measured on the source report sheet. */
export const REPORT_NEXT_TERM_BASELINE = 430.9;
export const REPORT_NEXT_TERM_FONT_SIZE = 7.5;
export const REPORT_NEXT_TERM_CLEARANCE = 4;
/** The height of one printed page: letter paper turned on its side. */
export const REPORT_PAGE_HEIGHT = 612;
/** Space available above the school heading on a tall card. */
export const REPORT_TOP_RECLAIM_MAX = 56;

/**
 * Tall cards first use the generous top margin, moving the whole composition
 * upward. Only height that still overflows after reclaiming that space needs
 * to be scaled down. Ordinary cards keep their original top margin.
 */
export function reportCardTopReclaim(naturalHeight: number): number {
  if (!Number.isFinite(naturalHeight) || naturalHeight <= REPORT_PAGE_HEIGHT) {
    return 0;
  }
  return Math.min(naturalHeight - REPORT_PAGE_HEIGHT, REPORT_TOP_RECLAIM_MAX);
}

/**
 * How much the sheet has to shrink to stay on one page.
 *
 * A class with many subjects makes the table taller than the paper. Printing a
 * second, nearly empty page would break the run of cards, so the whole sheet is
 * scaled down by just enough to fit. An ordinary card is never touched: the
 * scale is exactly one until the natural height passes the page.
 */
export function reportCardScale(naturalHeight: number): number {
  if (!Number.isFinite(naturalHeight) || naturalHeight <= REPORT_PAGE_HEIGHT) {
    return 1;
  }
  return REPORT_PAGE_HEIGHT / naturalHeight;
}

/**
 * How far everything under the table has to move down.
 *
 * A wrapped row makes the table taller; the footer moves by the same amount, so
 * the gap between the last rule and the grading scale never changes. The second
 * term covers the card that is already tall before any wrapping (many subjects)
 * and would otherwise push its last rule into the scale.
 */
export function reportCardFooterOffset(layout: ReportCardTableLayout): number {
  const overflowShift = Math.max(
    layout.bottom + REPORT_SCALE_CLEARANCE - REPORT_SCALE_TOP,
    0,
  );
  const noteTop = REPORT_NEXT_TERM_BASELINE - 0.837 * REPORT_NEXT_TERM_FONT_SIZE;
  const noteClearanceShift = Math.max(
    layout.bottom + REPORT_NEXT_TERM_CLEARANCE - noteTop,
    0,
  );
  return Math.max(layout.expandedBy, overflowShift, noteClearanceShift);
}

/**
 * Wrap labels conservatively so font substitution cannot clip a printed row.
 *
 * `fontSize` is the size the label is printed at: the subject name is 8.5pt and
 * the teacher is 7pt, so the two columns must be measured against different
 * em widths or one of them wraps at the wrong point.
 */
function wrapSubjectLabel(
  value: string,
  width: number,
  fontSize = 8.5,
): string[] {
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
  const measure = (word: string) =>
    [...word].reduce((total, character) => total + glyphWidth(character), 0);
  const limit = width / (fontSize * 1.08);

  /** Split a word that is wider than a whole line, character by character. */
  const hardBreak = (word: string): string[] => {
    const pieces: string[] = [];
    let piece = "";
    let pieceWidth = 0;
    for (const character of word) {
      const next = glyphWidth(character);
      if (piece && pieceWidth + next > limit) {
        pieces.push(piece);
        piece = "";
        pieceWidth = 0;
      }
      piece += character;
      pieceWidth += next;
    }
    if (piece) pieces.push(piece);
    return pieces;
  };

  const lines: string[] = [];
  let line = "";
  let measured = 0;
  for (const word of text.split(" ")) {
    const wordWidth = measure(word);
    const candidate = line ? measured + 0.3 + wordWidth : wordWidth;
    if (candidate <= limit) {
      line = line ? `${line} ${word}` : word;
      measured = candidate;
      continue;
    }
    // The word does not fit: close the line, then place the word on its own —
    // and only break inside it when the word alone is wider than the column.
    if (line) {
      lines.push(line);
      line = "";
      measured = 0;
    }
    if (wordWidth <= limit) {
      line = word;
      measured = wordWidth;
      continue;
    }
    const pieces = hardBreak(word);
    lines.push(...pieces.slice(0, -1));
    line = pieces.at(-1) ?? "";
    measured = measure(line);
  }
  if (line) lines.push(line);
  return lines.length ? lines : [""];
}

export function layoutReportCardTable(
  subjects: ReportSubject[],
  geometry: { top: number; inset: number },
): ReportCardTableLayout {
  const subjectRows = subjects.map((subject) => {
    const nameLines = wrapSubjectLabel(
      subject.name,
      REPORT_TABLE_COLUMN_WIDTHS[0] - 5.45,
      REPORT_TABLE_FONT_SIZES.subject,
    );
    const teacherLines = wrapSubjectLabel(
      subject.teacher,
      REPORT_TABLE_COLUMN_WIDTHS[12] - 4.1,
      REPORT_TABLE_FONT_SIZES.teacher,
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
  let expandedBy = 0;
  for (const [index, subject] of subjects.entries()) {
    const row = subjectRows[index];
    if (subject.group !== previousGroup) {
      rowsHeight += REPORT_TABLE_ROW_HEIGHTS.group;
      previousGroup = subject.group;
    }
    rowsHeight += row.height;
    expandedBy += row.height - REPORT_TABLE_ROW_HEIGHTS.subject;
  }

  // Each row height is the pitch between two rule centre lines: the row's rule
  // is drawn on its bottom edge. The frame's top border centre sits one inset
  // below the container's top, and the rows start there, so the bottom rule is
  // `top + inset + rowsHeight` — the frame's own thickness must not be added a
  // second time.
  const bottom = geometry.top + geometry.inset + rowsHeight;
  return { subjectRows, expandedBy, bottom };
}
