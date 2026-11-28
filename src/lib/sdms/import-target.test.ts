import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { ParsedCohortSheet } from "./workbook-parser";
import {
  importReadiness,
  localStudentEmail,
  localStudentUserId,
  selectSheetForCohort,
} from "./import-target";

function sheet(label: string): ParsedCohortSheet {
  return {
    sheetName: label,
    label,
    schoolName: null,
    grade: "S4",
    rawGrade: "S4",
    combination: "Sciences",
    normalizedCombination: "sciences",
    academicYear: { startYear: 2026, label: "2026/2027" },
    metadataSources: {},
    headerRow: 5,
    headers: {},
    students: [],
  };
}

describe("selecting a cohort sheet", () => {
  it("prefers the sheet whose label matches the cohort", () => {
    const selection = selectSheetForCohort(
      [sheet("S4 MS1"), sheet("S4 MS2")],
      "s4 ms2",
    );
    assert.equal(selection.sheet?.label, "S4 MS2");
    assert.equal(selection.error, undefined);
  });

  it("accepts a single sheet even when the tab is named differently", () => {
    const selection = selectSheetForCohort([sheet("Sheet1")], "S4 MS2");
    assert.equal(selection.sheet?.label, "Sheet1");
  });

  it("explains a multi-sheet workbook that matches nothing", () => {
    const selection = selectSheetForCohort(
      [sheet("S4 MS1"), sheet("S4 MS2")],
      "S5 MCB",
    );
    assert.match(selection.error ?? "", /none matches the cohort "S5 MCB"/);
    assert.match(selection.error ?? "", /S4 MS1/);
  });

  it("rejects a workbook with no student sheets", () => {
    const selection = selectSheetForCohort([], "S4 MS2");
    assert.match(selection.error ?? "", /no student sheets/i);
  });
});

describe("local student identity", () => {
  it("is stable, case-insensitive and visibly local", () => {
    const first = localStudentUserId("ab 00123456");
    const second = localStudentUserId("AB00123456");
    assert.equal(first, second);
    assert.match(first, /^dev-[a-f0-9]{24}$/);
  });

  it("separates different codes", () => {
    assert.notEqual(localStudentUserId("00123456"), localStudentUserId("00123457"));
  });

  it("uses a reserved, unreachable address for the roster row", () => {
    assert.equal(localStudentEmail("ab 00123456"), "ab00123456@students.invalid");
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
