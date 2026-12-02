import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { ParsedCohortSheet } from "./workbook-parser";
import { normalizeGrade } from "./import-normalization";
import {
  assignStudentsToStreams,
  groupSheetsByCohort,
  importReadiness,
  selectSheetsForCohort,
} from "./import-target";

function sheet(
  label: string,
  combination = "Sciences",
  startYear = 2026,
): ParsedCohortSheet {
  return {
    sheetName: `${label} ${combination}`,
    label,
    schoolName: null,
    grade: normalizeGrade(label) ?? "S4",
    rawGrade: normalizeGrade(label) ?? "S4",
    combination,
    normalizedCombination: combination.toLowerCase(),
    academicYear: { startYear, label: `${startYear}/${startYear + 1}` },
    metadataSources: {},
    headerRow: 5,
    headers: {},
    students: [],
  };
}

describe("grouping the sheets of a workbook", () => {
  it("keeps the streams of one class together", () => {
    const groups = groupSheetsByCohort([
      sheet("S4", "MS1"),
      sheet("S4", "MS2"),
      sheet("S4", "A&H"),
      sheet("S5", "MS1"),
    ]);
    assert.equal(groups.length, 2);
    assert.deepEqual(
      groups[0]?.map((entry) => entry.combination),
      ["MS1", "MS2", "A&H"],
    );
    assert.deepEqual(
      groups[1]?.map((entry) => entry.combination),
      ["MS1"],
    );
  });

  it("keeps two classes of the same name in different years apart", () => {
    const groups = groupSheetsByCohort([
      sheet("S4", "MS1", 2025),
      sheet("S4", "MS2", 2026),
    ]);
    assert.equal(groups.length, 2);
  });

  it("does not mind how the class is written", () => {
    const groups = groupSheetsByCohort([
      sheet("s4", "MS1"),
      sheet(" S4 ", "MS2"),
    ]);
    assert.equal(groups.length, 1);
  });

  it("moves the teacher-selected students between streams in the same class", () => {
    const ms1 = {
      ...sheet("S4", "MS1"),
      students: [
        { rowNumber: 2, code: "A1", nameAsImported: "Ada", displayName: "Ada", gender: null },
      ],
    };
    const ms2 = {
      ...sheet("S4", "MS2"),
      students: [
        { rowNumber: 2, code: "B2", nameAsImported: "Ben", displayName: "Ben", gender: null },
      ],
    };
    const result = assignStudentsToStreams([ms1, ms2], [
      { code: "A1", combination: "MS2" },
    ]);

    assert.equal(result.error, undefined);
    assert.deepEqual(result.sheets?.map((entry) => entry.students.map((row) => row.code)), [
      [],
      ["A1", "B2"],
    ]);
  });

  it("refuses stream choices from another class", () => {
    const source = {
      ...sheet("S4", "MS1"),
      students: [
        { rowNumber: 2, code: "A1", nameAsImported: "Ada", displayName: "Ada", gender: null },
      ],
    };
    const result = assignStudentsToStreams([source], [
      { code: "A1", combination: "S5 MS2" },
    ]);

    assert.match(result.error ?? "", /only be assigned to a stream in S4/);
  });

  it("refuses a student who appears on two stream sheets", () => {
    const ms1 = {
      ...sheet("S4", "MS1"),
      students: [
        { rowNumber: 2, code: "A1", nameAsImported: "Ada", displayName: "Ada", gender: null },
      ],
    };
    const ms2 = {
      ...sheet("S4", "MS2"),
      students: [
        { rowNumber: 2, code: "A1", nameAsImported: "Ada", displayName: "Ada", gender: null },
      ],
    };

    const result = assignStudentsToStreams([ms1, ms2], []);
    assert.match(result.error ?? "", /appears on both/);
    assert.match(result.error ?? "", /one stream sheet/);
  });

  it("rejects duplicate selections and codes outside the workbook", () => {
    const source = {
      ...sheet("S4", "MS1"),
      students: [
        { rowNumber: 2, code: "A1", nameAsImported: "Ada", displayName: "Ada", gender: null },
      ],
    };

    assert.match(
      assignStudentsToStreams([source], [
        { code: "A1", combination: "MS1" },
        { code: "A1", combination: "MS1" },
      ]).error ?? "",
      /more than one stream selected/,
    );
    assert.match(
      assignStudentsToStreams([source], [
        { code: "UNKNOWN", combination: "MS1" },
      ]).error ?? "",
      /not in this workbook/,
    );
  });
});

describe("selecting the sheets of a cohort", () => {
  it("takes every sheet that names the cohort", () => {
    const selection = selectSheetsForCohort(
      [sheet("S4", "MS1"), sheet("S4", "MS2"), sheet("S5", "MS1")],
      "s4",
    );
    assert.deepEqual(
      selection.sheets?.map((entry) => entry.combination),
      ["MS1", "MS2"],
    );
    assert.equal(selection.error, undefined);
  });

  it("accepts a single sheet even when the tab is named differently", () => {
    const selection = selectSheetsForCohort([sheet("Sheet1")], "S4 MS2");
    assert.equal(selection.sheets?.length, 1);
    assert.equal(selection.sheets?.[0]?.label, "Sheet1");
  });

  it("explains a multi-sheet workbook that matches nothing", () => {
    const selection = selectSheetsForCohort(
      [sheet("S4 MS1"), sheet("S4 MS2")],
      "S5 MCB",
    );
    assert.match(selection.error ?? "", /none matches the cohort "S5 MCB"/);
    assert.match(selection.error ?? "", /S4 MS1/);
  });

  it("rejects a workbook with no student sheets", () => {
    const selection = selectSheetsForCohort([], "S4 MS2");
    assert.match(selection.error ?? "", /no student sheets/i);
  });
});

describe("import readiness", () => {
  it("uses Firebase when both the service account and domain exist", () => {
    const readiness = importReadiness({
      firebaseAdmin: true,
      studentEmailDomain: true,
      devAuth: false,
    });
    assert.equal(readiness.mode, "firebase");
    assert.equal(readiness.canCreateAccounts, true);
    assert.equal(readiness.message, null);
  });

  it("falls back to local identities only when development auth is enabled", () => {
    const readiness = importReadiness({
      firebaseAdmin: false,
      studentEmailDomain: false,
      devAuth: true,
    });
    assert.equal(readiness.mode, "local");
    assert.equal(readiness.canCreateAccounts, true);
  });

  it("names the missing setting when no account can be created", () => {
    const readiness = importReadiness({
      firebaseAdmin: false,
      studentEmailDomain: false,
      devAuth: false,
    });
    assert.equal(readiness.mode, "unavailable");
    assert.match(readiness.message ?? "", /FIREBASE_SERVICE_ACCOUNT_KEY/);
  });
});
