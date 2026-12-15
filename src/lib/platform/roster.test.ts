import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  accountPlacement,
  cohortHeadcounts,
  cohortsWithHeadcounts,
  unplacedAccounts,
  type PlacementAccount,
  type PlacementCohort,
} from "./roster";

function account(
  id: string,
  role: string,
  schools: string[] = [],
  cohorts: string[] = [],
): PlacementAccount {
  return {
    id,
    email: `${id}@example.com`,
    displayName: id,
    role,
    schools,
    cohorts,
  };
}

describe("where an account sits", () => {
  it("places a student who is in a cohort", () => {
    assert.equal(
      accountPlacement(account("s1", "STUDENT", [], ["S4"])),
      "placed",
    );
  });

  it("places a teacher who is on a school's staff team", () => {
    assert.equal(
      accountPlacement(account("t1", "TEACHER", ["Cornerstone"], [])),
      "placed",
    );
  });

  it("leaves a student with neither unplaced", () => {
    assert.equal(accountPlacement(account("s2", "STUDENT")), "unplaced");
  });

  it("sets the unplaced students aside", () => {
    const accounts = [
      account("s1", "STUDENT", [], ["S4"]),
      account("s2", "STUDENT"),
      account("s3", "STUDENT", [], ["S4"]),
      account("t1", "TEACHER"),
    ];
    assert.deepEqual(
      unplacedAccounts(accounts).map((row) => row.id),
      ["s2"],
    );
  });

  it("does not call a teacher with no school unplaced", () => {
    // A teacher with no school is not a waiting student, so the rule that
    // sets people aside must not pick them up.
    assert.deepEqual(
      unplacedAccounts([account("t1", "TEACHER")]).map((row) => row.id),
      [],
    );
  });
});

describe("cohort headcounts", () => {
  it("counts the student accounts in each cohort", () => {
    const counts = cohortHeadcounts([
      account("s1", "STUDENT", [], ["S4"]),
      account("s2", "STUDENT", [], ["S4"]),
      account("s3", "STUDENT", [], ["S5"]),
    ]);
    assert.equal(counts.get("S4"), 2);
    assert.equal(counts.get("S5"), 1);
  });

  it("counts a student in two cohorts in both", () => {
    const counts = cohortHeadcounts([
      account("s1", "STUDENT", [], ["S4", "S5"]),
    ]);
    assert.equal(counts.get("S4"), 1);
    assert.equal(counts.get("S5"), 1);
  });

  it("does not count teachers in a cohort's headcount", () => {
    const counts = cohortHeadcounts([account("t1", "TEACHER", [], ["S4"])]);
    assert.equal(counts.get("S4"), undefined);
  });

  it("reports a cohort with nobody in it as empty rather than dropping it", () => {
    const cohorts: PlacementCohort[] = [
      {
        id: "c1",
        label: "S4",
        grade: "S4",
        school: "Cornerstone",
        members: 0,
      },
    ];
    const rows = cohortsWithHeadcounts(cohorts, []);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].headcount, 0);
  });

  it("prefers the account count over the stored membership count", () => {
    const cohorts: PlacementCohort[] = [
      {
        id: "c1",
        label: "S4",
        grade: "S4",
        school: "Cornerstone",
        // The stored count says 40, the accounts say 2. The accounts are what
        // the console shows, because that is what can be checked.
        members: 40,
      },
    ];
    const rows = cohortsWithHeadcounts(
      cohorts,
      [account("s1", "STUDENT", [], ["S4"]), account("s2", "STUDENT", [], ["S4"])],
    );
    assert.equal(rows[0].headcount, 2);
  });
});
