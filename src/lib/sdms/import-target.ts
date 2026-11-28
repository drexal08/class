import type { ParsedCohortSheet } from "./workbook-parser";

export type CohortSheetSelection =
  | { sheet: ParsedCohortSheet; error?: never }
  | { sheet?: never; error: string };

export type ImportReadiness = {
  canCreateAccounts: boolean;
  mode: "firebase" | "local" | "unavailable";
  message: string | null;
};

/**
 * A workbook uploaded from a cohort page belongs to that cohort.
 *
 * The sheet is chosen by label when the workbook carries several sheets, so a
 * school-wide workbook can still be imported from the right cohort page. A
 * single-sheet workbook is accepted whatever its tab is called: the common
 * case is a teacher exporting one class and leaving the default sheet name.
 */
export function selectSheetForCohort(
  sheets: ParsedCohortSheet[],
  cohortLabel: string,
): CohortSheetSelection {
  if (sheets.length === 0) {
    return { error: "The workbook contains no student sheets." };
  }

  const wanted = cohortLabel.trim().toLocaleLowerCase("en");
  const exact = sheets.find(
    (sheet) => sheet.label.trim().toLocaleLowerCase("en") === wanted,
  );
  if (exact) return { sheet: exact };
  if (sheets.length === 1) return { sheet: sheets[0] };

  const names = sheets.map((sheet) => `"${sheet.label}"`).join(", ");
  return {
    error: `This workbook has ${sheets.length} student sheets (${names}) and none matches the cohort "${cohortLabel}". Upload a single-cohort workbook, or rename the sheet to match.`,
  };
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
