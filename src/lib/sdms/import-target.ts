import type { ParsedCohortSheet } from "./workbook-parser";
import { normalizeAlias, normalizeGrade } from "./import-normalization";

export type CohortSheetSelection =
  | { sheets: ParsedCohortSheet[]; error?: never }
  | { sheets?: never; error: string };

export type ImportReadiness = {
  canCreateAccounts: boolean;
  mode: "firebase" | "local" | "unavailable";
  message: string | null;
};

/**
 * A workbook uploaded from a cohort page belongs to that grade and academic
 * year. Stream-specific sheet names such as "S4 MS1" and "S4 A&H" still name
 * the one S4 cohort.
 *
 * Every sheet for that grade is taken, because a class is written as
 * one sheet per stream — S4 has MS1, MS2 and A&H — and all of them belong to
 * the same cohort. A single-sheet workbook is accepted whatever its tab is
 * called: the common case is a teacher exporting one class and leaving the
 * default sheet name.
 */
export function selectSheetsForCohort(
  sheets: ParsedCohortSheet[],
  cohortLabel: string,
): CohortSheetSelection {
  if (sheets.length === 0) {
    return { error: "The workbook contains no student sheets." };
  }

  const wantedGrade = normalizeGrade(cohortLabel);
  const wanted = cohortLabel.trim().toLocaleLowerCase("en");
  const matches = sheets.filter((sheet) => {
    const sheetGrade = normalizeGrade(sheet.grade) ?? normalizeGrade(sheet.label);
    return wantedGrade
      ? sheetGrade === wantedGrade
      : sheet.label.trim().toLocaleLowerCase("en") === wanted;
  });
  if (matches.length > 0) return { sheets: matches };
  if (sheets.length === 1) return { sheets: [sheets[0]] };

  const names = sheets.map((sheet) => `"${sheet.label}"`).join(", ");
  return {
    error: `This workbook has ${sheets.length} student sheets (${names}) and none matches the cohort "${cohortLabel}". Upload a single-cohort workbook, or rename the sheet to match.`,
  };
}

/**
 * The sheets of one workbook, grouped by the class they belong to.
 *
 * A school writes one sheet per stream — S4 has MS1, MS2 and A&H. Their labels
 * may include the stream name, but grade and year identify the cohort. They are one cohort with three
 * streams, not three cohorts, so the sheets are grouped by class and the
 * streams become classes inside it.
 */
export function groupSheetsByCohort(
  sheets: ParsedCohortSheet[],
): ParsedCohortSheet[][] {
  const groups = new Map<string, ParsedCohortSheet[]>();
  for (const sheet of sheets) {
    const cohortLabel = normalizeGrade(sheet.grade) ?? normalizeGrade(sheet.label) ?? sheet.label;
    const key = `${cohortLabel.trim().toLocaleLowerCase("en")}\u0000${sheet.academicYear.startYear}`;
    const group = groups.get(key);
    if (group) group.push(sheet);
    else groups.set(key, [sheet]);
  }
  return [...groups.values()];
}

/**
 * One sheet per stream of a class.
 *
 * A stream can be written across more than one tab — a large roster split for
 * printing, or the same stream typed with different spacing or capitalisation.
 * Those tabs describe one roster class, so their students are combined. Left
 * as separate sheets, each tab would treat the students of the other tab as
 * absentees on a re-import and deactivate their enrollment.
 */
export function mergeSheetsByStream(
  sheets: ParsedCohortSheet[],
): ParsedCohortSheet[] {
  const byStream = new Map<string, ParsedCohortSheet>();
  for (const sheet of sheets) {
    const grade = normalizeGrade(sheet.grade) ?? normalizeGrade(sheet.label) ?? sheet.label;
    const key = [
      grade.trim().toLocaleLowerCase("en"),
      sheet.academicYear.startYear,
      sheet.normalizedCombination || normalizeAlias(sheet.combination),
    ].join("\u0000");
    const existing = byStream.get(key);
    if (!existing) {
      byStream.set(key, { ...sheet, students: [...sheet.students] });
      continue;
    }
    existing.students.push(...sheet.students);
  }
  return [...byStream.values()];
}

/**
 * Splits the members of a stream who are missing from their sheet into the
 * ones who changed stream and the ones who left the class.
 *
 * A student on another stream sheet of the same class has moved; only a
 * student on none of the class's sheets has left. The preview and the import
 * both use this, so the number the admin confirms is the number that moves.
 */
export function splitAbsentStudents<T>(
  rows: T[],
  codeOf: (row: T) => string | null | undefined,
  sheetCodes: ReadonlySet<string>,
  classCodes: ReadonlySet<string>,
): { missing: T[]; leftTheClass: T[] } {
  const missing = rows.filter((row) => {
    const code = codeOf(row);
    return !code || !sheetCodes.has(code);
  });
  return {
    missing,
    leftTheClass: missing.filter((row) => {
      const code = codeOf(row);
      return !code || !classCodes.has(code);
    }),
  };
}

export type StudentStreamAssignment = { code: string; combination: string };

export type StreamAssignmentResult =
  | { sheets: ParsedCohortSheet[]; error?: never }
  | { sheets?: never; error: string };

/**
 * Applies the teacher's stream choices while keeping every student inside
 * the class and academic year parsed from their original workbook sheet.
 */
export function assignStudentsToStreams(
  sheets: ParsedCohortSheet[],
  assignments: StudentStreamAssignment[],
): StreamAssignmentResult {
  // A student belongs to exactly one stream. A workbook that lists the same
  // code on two sheets would otherwise enroll them in both classes, so it is
  // refused before any choice is applied.
  const seenCode = new Map<string, string>();
  for (const sheet of sheets) {
    for (const student of sheet.students) {
      const firstSheet = seenCode.get(student.code);
      if (firstSheet !== undefined) {
        return {
          error:
            firstSheet === sheet.sheetName
              ? `Student ${student.code} appears more than once on "${sheet.sheetName}".`
              : `Student ${student.code} appears on both "${firstSheet}" and "${sheet.sheetName}". A student can only be on one stream sheet.`,
        };
      }
      seenCode.set(student.code, sheet.sheetName);
    }
  }

  const selectedStreamByCode = new Map<string, string>();
  for (const assignment of assignments) {
    if (selectedStreamByCode.has(assignment.code)) {
      return { error: "Student " + assignment.code + " has more than one stream selected." };
    }
    selectedStreamByCode.set(assignment.code, assignment.combination);
  }

  const groups = groupSheetsByCohort(sheets);
  const knownCodes = new Set<string>();
  const output: ParsedCohortSheet[] = [];

  for (const group of groups) {
    const streams = new Set(group.map((sheet) => sheet.combination));
    const students = group.flatMap((sheet) =>
      sheet.students.map((student) => {
        knownCodes.add(student.code);
        return { student, originalStream: sheet.combination };
      }),
    );
    const assigned = new Map<string, typeof students>();
    for (const stream of streams) assigned.set(stream, []);

    for (const entry of students) {
      const stream =
        selectedStreamByCode.get(entry.student.code) ?? entry.originalStream;
      const target = assigned.get(stream);
      if (!target) {
        return {
          error:
            "Student " +
            entry.student.code +
            " can only be assigned to a stream in " +
            (group[0]?.label ?? "this class") +
            ".",
        };
      }
      target.push(entry);
    }

    for (const sheet of group) {
      output.push({
        ...sheet,
        students: (assigned.get(sheet.combination) ?? []).map(
          (entry) => entry.student,
        ),
      });
    }
  }

  const unknownCode = assignments.find(
    (assignment) => !knownCodes.has(assignment.code),
  );
  if (unknownCode) {
    return { error: "Student " + unknownCode.code + " is not in this workbook." };
  }
  return { sheets: output };
}

/**
 * Whether this deployment can create student accounts, and how.
 *
 * The UI shows this before the upload so a missing Firebase service account
 * reads as a configuration problem rather than a broken file.
 */
export function importReadiness(options: {
  firebaseAdmin: boolean;
  studentEmailDomain: boolean;
  devAuth: boolean;
}): ImportReadiness {
  if (options.firebaseAdmin && options.studentEmailDomain) {
    return {
      canCreateAccounts: true,
      mode: "firebase",
      message: null,
    };
  }
  if (options.devAuth) {
    return {
      canCreateAccounts: true,
      mode: "local",
      message:
        "Firebase Admin is not configured. Students will be imported into the roster with local development identities, and the student-code sign-in will stay unavailable.",
    };
  }
  if (options.firebaseAdmin && !options.studentEmailDomain) {
    return {
      canCreateAccounts: false,
      mode: "unavailable",
      message:
        "Firebase Admin is configured but NEXT_PUBLIC_STUDENT_EMAIL_DOMAIN is missing, so student sign-in addresses cannot be generated.",
    };
  }
  return {
    canCreateAccounts: false,
    mode: "unavailable",
    message:
      "Student accounts cannot be created: FIREBASE_SERVICE_ACCOUNT_KEY is not configured on this deployment.",
  };
}
