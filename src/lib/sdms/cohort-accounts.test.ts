import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { accountLeavesWithCohort, type CohortAccountState } from "./cohort-accounts";

function account(overrides: Partial<CohortAccountState> = {}): CohortAccountState {
  return {
    role: "STUDENT",
    isAdmin: false,
    platformRole: "USER",
    otherCohortMemberships: 0,
    schoolMemberships: 0,
    ownedCourses: 0,
    markedSessions: 0,
    ...overrides,
  };
}

describe("accounts that leave with a deleted cohort", () => {
  it("removes a student whose only class this is", () => {
    assert.equal(accountLeavesWithCohort(account()), true);
  });

  it("keeps a student who is still on another cohort", () => {
    assert.equal(
      accountLeavesWithCohort(account({ otherCohortMemberships: 1 })),
      false,
    );
  });

  it("keeps staff, admins and superusers", () => {
    assert.equal(accountLeavesWithCohort(account({ role: "TEACHER" })), false);
    assert.equal(accountLeavesWithCohort(account({ isAdmin: true })), false);
    assert.equal(
      accountLeavesWithCohort(account({ platformRole: "SUPERUSER" })),
      false,
    );
    assert.equal(accountLeavesWithCohort(account({ schoolMemberships: 1 })), false);
  });

  it("keeps an account that still owns classes or attendance sessions", () => {
    assert.equal(accountLeavesWithCohort(account({ ownedCourses: 1 })), false);
    assert.equal(accountLeavesWithCohort(account({ markedSessions: 1 })), false);
  });
});
