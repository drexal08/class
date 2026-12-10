/**
 * The report card: its settings, its columns and its grading scale.
 *
 * The printed sheet uses a school-specific template on a landscape page. The
 * Cornerstone Leadership Academy details below are defaults only for schools
 * whose name identifies that school; other schools get neutral defaults.
 *
 * The assessment columns are the CLA Bridge's own columns — BOT, CAT, GW, EUA,
 * MT and EOT with their maxima — so a mark entered in the gradebook lands in
 * the same place as a mark entered in the bridge. The rule that turns six
 * columns into a term average is the bridge's rule too: the columns add up to
 * four hundred points.
 *
 * Pure functions only: no Prisma, no React, no `server-only`.
 */

import { TARGET_COLUMNS } from "@/lib/bridge/target-table";

/** One assessment column of the report card. */
export type ReportColumn = {
  key: string;
  /** The points the column is worth, as the bridge defines it. */
  max: number;
  /** The short name printed in the table header. */
  label: string;
  /** The legend under the table. */
  meaning: string;
};

export const REPORT_COLUMNS: ReportColumn[] = [
  { key: "BOT", max: 100, label: "BOT /100", meaning: "Beginning Of Term" },
  { key: "CAT", max: 40, label: "CAT /40", meaning: "Continuous Assessment" },
  { key: "GW", max: 10, label: "GW /10", meaning: "Group Work" },
  { key: "EUA", max: 50, label: "EUA /50", meaning: "End of Unit Assessment" },
  { key: "MT", max: 100, label: "MT /100", meaning: "Mid Term" },
  { key: "EOT", max: 100, label: "EOT /100", meaning: "End Of Term" },
];

/** The total the six columns add up to. */
export const REPORT_TERM_MAX = TARGET_COLUMNS.reduce(
  (sum, column) => sum + column.max,
  0,
);

/**
 * The names a gradebook category may use for a column.
 *
 * A teacher writes "BOT" or "Beginning of Term"; both are the same column.
 */
const COLUMN_ALIASES: Record<string, string[]> = {
  BOT: ["bot", "beginningofterm", "beginningoftheterm", "beginning"],
  CAT: ["cat", "continuousassessment", "continuousassessments"],
  GW: ["gw", "groupwork", "groupworks"],
  EUA: ["eua", "endofunitassessment", "unitassessment", "endofunit"],
  MT: ["mt", "mid", "midterm", "midtermassessment"],
  EOT: ["eot", "endofterm", "endoftermassessment", "final"],
};

function normalizeName(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, "");
}

/** The column a category belongs to, or null when it is not one. */
export function columnForCategory(name: string): string | null {
  const normalized = normalizeName(name);
  for (const [key, aliases] of Object.entries(COLUMN_ALIASES)) {
    if (aliases.includes(normalized)) return key;
  }
  return null;
}

/** Keep the report-card teacher column compact and free of account identifiers. */
export function reportTeacherLabel(name: string | null | undefined): string {
  const parts = name?.trim().split(/\s+/).filter(Boolean) ?? [];
  if (parts.length === 0 || parts.some((part) => part.includes("@"))) return "";
  const first = parts[0].replace(/[^\p{L}'’-]/gu, "").toLocaleUpperCase("en");
  if (!first) return "";
  const second = parts[1]?.replace(/[^\p{L}'’-]/gu, "");
  return second ? `${first} ${Array.from(second)[0].toLocaleUpperCase("en")}.` : first;
}

/** One band of the grading scale, as printed under the table. */
export type GradingBand = {
  /** The lowest percentage in the band. */
  min: number;
  /** The highest percentage in the band. */
  max: number;
  /** The letter grade. */
  label: string;
  /** The points a subject carries in this band. */
  corePoints: string;
};

/**
 * The scale from the school template. The admin can change every row.
 *
 * The bands are the ones the school prints: an A is ninety or more, and the
 * points are what a subject is worth in that band.
 */
export const DEFAULT_GRADING_SCALE: GradingBand[] = [
  { min: 90, max: 100, label: "A", corePoints: "18" },
  { min: 80, max: 89, label: "B", corePoints: "15" },
  { min: 75, max: 79, label: "C", corePoints: "12" },
  { min: 70, max: 74, label: "D", corePoints: "09" },
  { min: 65, max: 69, label: "E", corePoints: "06" },
  { min: 55, max: 64, label: "S", corePoints: "03" },
  { min: 0, max: 54, label: "F", corePoints: "00" },
];

/** The letter a percentage earns. */
export function gradeFor(
  percentage: number,
  scale: GradingBand[] = DEFAULT_GRADING_SCALE,
): string {
  const band = scale.find(
    (entry) => percentage >= entry.min && percentage <= entry.max,
  );
  if (band) return band.label;
  const fallback = scale.find((entry) => percentage >= entry.min);
  return fallback?.label ?? "—";
}

/** The settings a school can change about its printed report card. */
export type ReportCardSettings = {
  /** The name printed at the top, in capitals. */
  schoolName: string;
  poBox: string;
  phone: string;
  website: string;
  email: string;
  /** The line under the contact block. */
  title: string;
  /** The crest on the left of the header. */
  crestUrl: string | null;
  /** The uploaded crest, held in object storage. */
  crestKey: string | null;
  /** The emblem on the right of the header. */
  emblemUrl: string | null;
  /** The uploaded emblem, held in object storage. */
  emblemKey: string | null;
  /** The stamp that lands in the signature box. */
  stampUrl: string | null;
  /** The uploaded stamp, held in object storage. */
  stampKey: string | null;
  /** "Term 2 begins on January 6, 2025." */
  nextTermLabel: string;
  nextTermStartsOn: string | null;
  /** The grading scale printed under the table. */
  gradingScale: GradingBand[];
  /** The name of the row that carries the notes under the scale. */
  gradingNoteLabel: string;
  /** The note under the left half of the grading scale. */
  gradingNoteLeft: string;
  /** The note under the right half of the grading scale. */
  gradingNoteRight: string;
  /** Extra lines printed under the legend. */
  extraNotes: string[];
  /** Whether the class average column is printed. */
  showClassAverage: boolean;
  /** The report cards the students may open: a cohort, for a term. */
  published: ReportCardPublication[];
  /** Per-stream subjects configured by the school admin. */
  curriculum: Record<string, CurriculumSubject[]>;
};

export type CurriculumSubject = {
  name: string;
  kind: "CORE" | "SUBSIDIARY";
  credits: number;
  /**
   * A disabled subject keeps its class, grades and enrolment rows, but is
   * hidden from the students' dashboard and class list until it is enabled
   * again or deleted.
   */
  disabled?: boolean;
};

/**
 * One published report card.
 *
 * A school publishes the cards of a cohort for a term when the term is over:
 * the student may then open their own card, download it and print it. Nothing
 * is published until the admin says so.
 */
export type ReportCardPublication = {
  cohortId: string;
  termId: string;
};

/** Whether a cohort's cards for a term have been published. */
export function isPublished(
  settings: ReportCardSettings,
  cohortId: string | null,
  termId: string,
): boolean {
  if (!cohortId) return false;
  return settings.published.some(
    (entry) => entry.cohortId === cohortId && entry.termId === termId,
  );
}

/** Neutral defaults for schools that have not configured a report card yet. */
export const DEFAULT_REPORT_CARD_SETTINGS: ReportCardSettings = {
  schoolName: "",
  poBox: "",
  phone: "",
  website: "",
  email: "",
  title: "STUDENT REPORT CARD",
  crestUrl: null,
  crestKey: null,
  emblemUrl: null,
  emblemKey: null,
  stampUrl: null,
  stampKey: null,
  nextTermLabel: "",
  nextTermStartsOn: null,
  gradingScale: DEFAULT_GRADING_SCALE,
  gradingNoteLabel: "NOTES",
  gradingNoteLeft: "",
  gradingNoteRight: "",
  extraNotes: [],
  showClassAverage: true,
  published: [],
  curriculum: {},
};

/** Cornerstone Leadership Academy's real report-card template and details. */
export const CORNERSTONE_REPORT_CARD_SETTINGS: ReportCardSettings = {
  schoolName: "CORNERSTONE LEADERSHIP ACADEMY - RWANDA",
  poBox: "3793 KIGALI",
  phone: "+250781839666",
  website: "https://cornerstoneschoolsafrica.org",
  email: "cla.rwanda@cdafrica.org",
  title: "STUDENT TERMLY REPORT",
  crestUrl: null,
  crestKey: null,
  emblemUrl: null,
  emblemKey: null,
  stampUrl: null,
  stampKey: null,
  nextTermLabel: "",
  nextTermStartsOn: null,
  gradingScale: DEFAULT_GRADING_SCALE,
  gradingNoteLabel: "NOTE",
  gradingNoteLeft: "% : 00 - 39 : Grade : F; Points : 0",
  gradingNoteRight: "% : 40 - 100 : Grade : S; Points : 1",
  extraNotes: [],
  showClassAverage: true,
  published: [],
  curriculum: {},
};

export function isCornerstoneLeadershipSchool(name: string | null | undefined) {
  return Boolean(name?.toLowerCase().includes("cornerstone leadership academy"));
}

/** Reads a school's saved template using defaults specific to its identity. */
export function readSchoolReportCardSettings(
  value: unknown,
  schoolName: string | null | undefined,
): ReportCardSettings {
  const isCornerstone = isCornerstoneLeadershipSchool(schoolName);
  const defaults = isCornerstone
    ? CORNERSTONE_REPORT_CARD_SETTINGS
    : DEFAULT_REPORT_CARD_SETTINGS;
  const settings = readReportCardSettings(value, defaults);

  // Older versions exposed the Cornerstone defaults to every school. Ignore
  // that accidental saved template for any school that is not Cornerstone.
  if (!isCornerstone && isCornerstoneLeadershipSchool(settings.schoolName)) {
    return { ...DEFAULT_REPORT_CARD_SETTINGS, schoolName: schoolName ?? "" };
  }

  return {
    ...settings,
    schoolName: settings.schoolName || schoolName || "",
  };
}

function text(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function optionalText(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0 ? value : null;
}

function scaleFrom(value: unknown, fallback: GradingBand[]): GradingBand[] {
  if (!Array.isArray(value) || value.length === 0) return fallback;
  const bands = value
    .map((entry): GradingBand | null => {
      if (!entry || typeof entry !== "object") return null;
      const row = entry as Record<string, unknown>;
      const min = Number(row.min);
      const max = Number(row.max);
      if (!Number.isFinite(min) || !Number.isFinite(max)) return null;
      return {
        min,
        max,
        label: text(row.label, "—"),
        corePoints: text(row.corePoints),
      };
    })
    .filter((entry): entry is GradingBand => entry !== null);
  return bands.length > 0 ? bands : fallback;
}

/**
 * The settings as stored, with anything missing filled in.
 *
 * The stored value is JSON the admin typed into a form, so it is read
 * defensively: a half-written row still produces a printable sheet.
 */
export function readReportCardSettings(
  value: unknown,
  defaults: ReportCardSettings = DEFAULT_REPORT_CARD_SETTINGS,
): ReportCardSettings {
  if (!value || typeof value !== "object") {
    return { ...defaults };
  }
  const row = value as Record<string, unknown>;
  return {
    schoolName: text(row.schoolName),
    poBox: text(row.poBox),
    phone: text(row.phone),
    website: text(row.website),
    email: text(row.email),
    title: text(row.title, defaults.title),
    crestUrl: optionalText(row.crestUrl),
    crestKey: optionalText(row.crestKey),
    emblemUrl: optionalText(row.emblemUrl),
    emblemKey: optionalText(row.emblemKey),
    stampUrl: optionalText(row.stampUrl),
    stampKey: optionalText(row.stampKey),
    nextTermLabel: text(row.nextTermLabel),
    nextTermStartsOn: optionalText(row.nextTermStartsOn),
    gradingScale: scaleFrom(row.gradingScale, defaults.gradingScale),
    gradingNoteLabel: text(
      row.gradingNoteLabel,
      defaults.gradingNoteLabel,
    ),
    gradingNoteLeft: text(
      row.gradingNoteLeft,
      defaults.gradingNoteLeft,
    ),
    gradingNoteRight: text(
      row.gradingNoteRight,
      defaults.gradingNoteRight,
    ),
    extraNotes: Array.isArray(row.extraNotes)
      ? row.extraNotes.filter((note): note is string => typeof note === "string")
      : [],
    showClassAverage: row.showClassAverage !== false,
    published: publicationsFrom(row.published),
    curriculum: curriculumFrom(row.curriculum),
  };
}

function curriculumFrom(value: unknown): Record<string, CurriculumSubject[]> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const result: Record<string, CurriculumSubject[]> = {};
  for (const [combinationId, entries] of Object.entries(value)) {
    if (!Array.isArray(entries)) continue;
    const seen = new Set<string>();
    result[combinationId] = entries.flatMap((entry) => {
      if (!entry || typeof entry !== "object") return [];
      const row = entry as Record<string, unknown>;
      const name = text(row.name).trim();
      const key = name.toLocaleLowerCase("en");
      const kind: CurriculumSubject["kind"] | null = row.kind === "CORE" || row.kind === "SUBSIDIARY" ? row.kind : null;
      const credits = Number(row.credits);
      if (!name || name.length > 120 || !kind || !Number.isFinite(credits) || credits < 0 || credits > 20 || seen.has(key)) {
        return [];
      }
      seen.add(key);
      return [{ name, kind, credits, disabled: row.disabled === true }];
    }).slice(0, 50);
  }
  return result;
}

/** The published entries, read defensively: a half-written row is dropped. */
function publicationsFrom(value: unknown): ReportCardPublication[] {
  if (!Array.isArray(value)) return [];
  const entries: ReportCardPublication[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const row = item as Record<string, unknown>;
    const cohortId = typeof row.cohortId === "string" ? row.cohortId : "";
    const termId = typeof row.termId === "string" ? row.termId : "";
    if (!cohortId || !termId) continue;
    if (entries.some((entry) => entry.cohortId === cohortId && entry.termId === termId)) {
      continue;
    }
    entries.push({ cohortId, termId });
  }
  return entries;
}

/** One subject row of the printed table. */
export type ReportSubject = {
  /** The subject as printed. */
  name: string;
  /** "Core subjects" or "Subsidiary" — the group heading. */
  group: string;
  /** The six column values, keyed by column. Null means "not marked yet". */
  columns: Record<string, number | null>;
  /** The credits the subject carries. */
  credits: number;
  /** The teacher who owns the class. */
  teacher: string;
  /** The average of the whole class in this subject. */
  classAverage: number | null;
  /**
   * The average printed in the average column.
   *
   * The gradebook works the average out from the six columns, but the CLA
   * Bridge keeps its own mark for a subject, so the preview prints that one.
   */
  average?: number | null;
};

/** A finished report card, ready to print. */
export type ReportCard = {
  settings: ReportCardSettings;
  student: {
    name: string;
    registrationNumber: string;
    className: string;
    year: string;
  };
  term: {
    name: string;
    academicYear: string;
    /** "2024-2025 - TERM: 1" */
    label: string;
  };
  subjects: ReportSubject[];
  totals: {
    credits: number;
    score: number;
    average: number | null;
    position: string | null;
  };
  /** Whether the sheet carries a translucent UNOFFICIAL watermark. */
  showUnofficialWatermark: boolean;
};

/** The group headings, in the order the table prints them. */
const GROUP_ORDER = ["Core subjects", "Subsidiary", "Subjects"];

/**
 * The finished table: the subjects in their groups, the totals and the
 * position of the student among the class.
 *
 * The subject average follows the bridge: the columns that are filled are
 * added up and divided by the points those columns are worth. A subject with
 * every column filled is out of four hundred.
 */
export function buildReportCard(input: {
  settings: ReportCardSettings;
  student: ReportCard["student"];
  term: ReportCard["term"];
  subjects: ReportSubject[];
  /** The number of students in the class, for the position line. */
  classSize?: number;
  /** The student's rank in the class, one for the first. */
  rank?: number | null;
  /** Whether the sheet carries a translucent UNOFFICIAL watermark. */
  showUnofficialWatermark?: boolean;
}): ReportCard {
  const normalizedSubjects = input.subjects.map((subject) => ({
    ...subject,
    average:
      subject.average == null
        ? subjectAverage(subject.columns)
        : Math.round(subject.average),
  }));
  const groups = new Map<string, ReportSubject[]>();
  for (const subject of normalizedSubjects) {
    const bucket = groups.get(subject.group) ?? [];
    bucket.push(subject);
    groups.set(subject.group, bucket);
  }

  const ordered = [...groups.entries()].sort(
    (left, right) =>
      GROUP_ORDER.indexOf(left[0]) - GROUP_ORDER.indexOf(right[0]),
  );

  let totalCredits = 0;
  let totalScore = 0;
  for (const subject of normalizedSubjects) {
    const average = subject.average ?? subjectAverage(subject.columns);
    if (average === null) continue;
    totalCredits += subject.credits;
    totalScore += Math.round(average * subject.credits);
  }

  // The total average is the one figure that keeps a decimal place: it is the
  // score divided by the credits, and rounding it to a whole number would lose
  // the fraction the school prints.
  const average =
    totalCredits > 0
      ? Math.round((totalScore / totalCredits) * 10) / 10
      : null;

  const position =
    input.rank != null &&
    input.rank > 0 &&
    input.classSize != null &&
    input.classSize > 0
      ? `${input.rank}/${input.classSize}`
      : null;

  return {
    settings: input.settings,
    student: input.student,
    term: input.term,
    subjects: ordered.flatMap(([, subjects]) => subjects),
    totals: {
      credits: totalCredits,
      score: totalScore,
      average,
      position,
    },
    showUnofficialWatermark: input.showUnofficialWatermark ?? false,
  };
}

/**
 * The average of a subject from its columns.
 *
 * Every filled column counts for the points it is worth, so a subject with
 * only the mid-term mark is not penalised for the assessments that have not
 * happened yet. This is the bridge's `recordedAverage`, and it is why the
 * printed sheet can show a report card halfway through a term.
 */
export function subjectAverage(
  columns: Record<string, number | null>,
): number | null {
  let earned = 0;
  let possible = 0;
  for (const column of REPORT_COLUMNS) {
    const value = columns[column.key];
    if (value === null || value === undefined) continue;
    earned += value;
    possible += column.max;
  }
  if (possible <= 0) return null;
  return Math.round((earned / possible) * 100);
}
