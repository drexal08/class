import type { ParsedCohortSheet } from "./workbook-parser";

export type CohortSheetSelection =
  | { sheets: ParsedCohortSheet[]; error?: never }
  | { sheets?: never; error: string };

export type ImportReadiness = {
  canCreateAccounts: boolean;
  mode: "firebase" | "local" | "unavailable";
  message: string | null;
};

/**
 * A workbook uploaded from a cohort page belongs to that cohort.
 *
 * Every sheet that names the cohort is taken, because a class is written as
 * one sheet per stream — S4 has MS1, MS2 and A&H — and all of them are the
 * same class. A single-sheet workbook is accepted whatever its tab is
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

  const wanted = cohortLabel.trim().toLocaleLowerCase("en");
  const matches = sheets.filter(
    (sheet) => sheet.label.trim().toLocaleLowerCase("en") === wanted,
  );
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
 * A school writes one sheet per stream — S4 has MS1, MS2 and A&H — and every
 * one of those sheets names the same class. They are one cohort with three
 * streams, not three cohorts, so the sheets are grouped by class and the
 * streams become classes inside it.
 */
export function groupSheetsByCohort(
  sheets: ParsedCohortSheet[],
): ParsedCohortSheet[][] {
  const groups = new Map<string, ParsedCohortSheet[]>();
  for (const sheet of sheets) {
    const key = `${sheet.label.trim().toLocaleLowerCase("en")}\u0000${sheet.academicYear.startYear}`;
    const group = groups.get(key);
    if (group) group.push(sheet);
    else groups.set(key, [sheet]);
  }
  return [...groups.values()];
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
