import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  cohortScopeDecision,
  courseSchoolScopeDecision,
  platformScopeDecision,
  schoolScopeDecision,
  type SchoolMembership,
} from "./scope";

/**
 * Cross-school isolation.
 *
 * The `schoolId` foreign keys make the *database* refuse a row that points at
 * the wrong school. These tests pin the *rules* that decide whether a caller
 * may act in a school at all — the layer above the schema.
 *
 * The case that matters most is the same person holding a powerful role in
 * one school and nothing in another. A rule that only looked at the role
 * would let School A's admin into School B.
 */

const SCHOOL_A = "school-a";
const SCHOOL_B = "school-b";

function membership(
  schoolId: string,
  role: SchoolMembership["role"] = "TEACHER",
  status = "ACTIVE",
): SchoolMembership {
  return { schoolId, role, status };
}

describe("school scope", () => {
  it("lets an active member of that school act", () => {
    const decision = schoolScopeDecision({
      targetSchoolId: SCHOOL_A,
      membership: membership(SCHOOL_A),
    });
    assert.equal(decision.allowed, true);
    assert.equal(decision.allowed && decision.isAdmin, false);
  });

  it("refuses a member of another school", () => {
    const decision = schoolScopeDecision({
      targetSchoolId: SCHOOL_B,
      membership: membership(SCHOOL_A),
    });
    assert.equal(decision.allowed, false);
    assert.match(
      decision.allowed ? "" : decision.reason,
      /not an active member of this school/,
    );
  });

  it("refuses an admin of another school", () => {
    // The dangerous case: the caller is an ADMIN — of the wrong school.
    const decision = schoolScopeDecision({
      targetSchoolId: SCHOOL_B,
      membership: membership(SCHOOL_A, "ADMIN"),
    });
    assert.equal(decision.allowed, false);
  });

  it("refuses a caller with no membership at all", () => {
    const decision = schoolScopeDecision({
      targetSchoolId: SCHOOL_A,
      membership: null,
    });
    assert.equal(decision.allowed, false);
  });

  it("refuses a membership that is not active", () => {
    for (const status of ["PENDING", "SUSPENDED", "REJECTED"]) {
      const decision = schoolScopeDecision({
        targetSchoolId: SCHOOL_A,
        membership: membership(SCHOOL_A, "ADMIN", status),
      });
      assert.equal(decision.allowed, false, `status ${status} must not be allowed`);
    }
  });

  it("refuses a teacher when the action needs an admin", () => {
    const decision = schoolScopeDecision({
      targetSchoolId: SCHOOL_A,
      membership: membership(SCHOOL_A, "TEACHER"),
      requireAdmin: true,
    });
    assert.equal(decision.allowed, false);
    assert.match(decision.allowed ? "" : decision.reason, /Only a school admin/);
  });

  it("lets an admin of that school act as an admin", () => {
    const decision = schoolScopeDecision({
      targetSchoolId: SCHOOL_A,
      membership: membership(SCHOOL_A, "ADMIN"),
      requireAdmin: true,
    });
    assert.equal(decision.allowed, true);
    assert.equal(decision.allowed && decision.isAdmin, true);
  });

  it("does not let an admin of one school act as an admin of another", () => {
    const decision = schoolScopeDecision({
      targetSchoolId: SCHOOL_B,
      membership: membership(SCHOOL_A, "ADMIN"),
      requireAdmin: true,
    });
    assert.equal(decision.allowed, false);
  });
});

describe("cohort scope", () => {
  const base = {
    schoolId: SCHOOL_A,
    isOwner: false,
    teachesInCohort: false,
  };

  it("lets any active member of the cohort's school read it", () => {
    const decision = cohortScopeDecision({
      ...base,
      membership: membership(SCHOOL_A),
      level: "read",
    });
    assert.equal(decision.allowed, true);
  });

  it("refuses a member of another school", () => {
    const decision = cohortScopeDecision({
      ...base,
      membership: membership(SCHOOL_B),
      level: "read",
    });
    assert.equal(decision.allowed, false);
  });

  it("refuses an admin of another school", () => {
    const decision = cohortScopeDecision({
      ...base,
      membership: membership(SCHOOL_B, "ADMIN"),
      level: "read",
    });
    assert.equal(decision.allowed, false);
  });

  it("refuses a cohort with no school", () => {
    const decision = cohortScopeDecision({
      ...base,
      schoolId: null,
      membership: membership(SCHOOL_A),
      level: "read",
    });
    assert.equal(decision.allowed, false);
  });

  it("refuses the owner role to an ordinary teacher", () => {
    const decision = cohortScopeDecision({
      ...base,
      membership: membership(SCHOOL_A),
      level: "owner",
    });
    assert.equal(decision.allowed, false);
    assert.match(
      decision.allowed ? "" : decision.reason,
      /cohort owner or a school admin/,
    );
  });

  it("lets the owner manage their own cohort", () => {
    const decision = cohortScopeDecision({
      ...base,
      membership: membership(SCHOOL_A),
      isOwner: true,
      level: "owner",
    });
    assert.equal(decision.allowed, true);
  });

  it("lets a school admin manage a cohort they do not own", () => {
    const decision = cohortScopeDecision({
      ...base,
      membership: membership(SCHOOL_A, "ADMIN"),
      level: "manager",
    });
    assert.equal(decision.allowed, true);
  });

  it("refuses the manager role to a teacher of another school", () => {
    const decision = cohortScopeDecision({
      ...base,
      membership: membership(SCHOOL_B),
      teachesInCohort: true,
      level: "manager",
    });
    assert.equal(decision.allowed, false);
  });

  it("lets a teacher of the cohort manage it", () => {
    const decision = cohortScopeDecision({
      ...base,
      membership: membership(SCHOOL_A),
      teachesInCohort: true,
      level: "manager",
    });
    assert.equal(decision.allowed, true);
  });

  it("refuses the manager role to a teacher who teaches nothing in it", () => {
    const decision = cohortScopeDecision({
      ...base,
      membership: membership(SCHOOL_A),
      level: "manager",
    });
    assert.equal(decision.allowed, false);
    assert.match(
      decision.allowed ? "" : decision.reason,
      /Only a teacher of this cohort/,
    );
  });
});

describe("platform scope", () => {
  it("lets a superuser through", () => {
    const decision = platformScopeDecision({ platformRole: "SUPERUSER" });
    assert.equal(decision.allowed, true);
  });

  it("refuses everybody else", () => {
    for (const role of [null, undefined, "USER"]) {
      const decision = platformScopeDecision({ platformRole: role });
      assert.equal(decision.allowed, false);
      assert.match(
        decision.allowed ? "" : decision.reason,
        /Only platform superusers/,
      );
    }
  });
});

describe("the school overlay on a class", () => {
  it("gives a school admin the overlay on their own school's class", () => {
    const decision = courseSchoolScopeDecision({
      schoolId: SCHOOL_A,
      schoolDisabled: false,
      membership: membership(SCHOOL_A, "ADMIN"),
    });
    assert.equal(decision.allowed, true);
    assert.equal(decision.allowed && decision.isSchoolAdmin, true);
  });

  it("does not give a school admin the overlay on another school's class", () => {
    const decision = courseSchoolScopeDecision({
      schoolId: SCHOOL_B,
      schoolDisabled: false,
      membership: membership(SCHOOL_A, "ADMIN"),
    });
    assert.equal(decision.allowed, true);
    assert.equal(decision.allowed && decision.isSchoolAdmin, false);
  });

  it("does not give an ordinary teacher the overlay", () => {
    const decision = courseSchoolScopeDecision({
      schoolId: SCHOOL_A,
      schoolDisabled: false,
      membership: membership(SCHOOL_A, "TEACHER"),
    });
    assert.equal(decision.allowed && decision.isSchoolAdmin, false);
  });

  it("refuses everything in a disabled school", () => {
    const decision = courseSchoolScopeDecision({
      schoolId: SCHOOL_A,
      schoolDisabled: true,
      membership: membership(SCHOOL_A, "ADMIN"),
    });
    assert.equal(decision.allowed, false);
    assert.match(decision.allowed ? "" : decision.reason, /school is disabled/);
  });

  it("leaves a legacy class with no school alone", () => {
    const decision = courseSchoolScopeDecision({
      schoolId: null,
      schoolDisabled: false,
      membership: null,
    });
    assert.equal(decision.allowed, true);
    assert.equal(decision.allowed && decision.isSchoolAdmin, false);
  });
});
