import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { unconfiguredCleanup } from "./firebase-account-cleanup";

/**
 * The rule this file protects:
 *
 * A deployment without a Firebase credential cannot close a sign-in account,
 * so it must say so. Reporting "nothing failed" there is what allowed a
 * cohort to be deleted while every one of its students kept a working
 * sign-in. `delete-accounts.ts` calls this rule when the credential is
 * missing; the rule itself lives here so it can be tested without the
 * `server-only` module.
 */
describe("closing accounts without a Firebase credential", () => {
  it("reports every account as a failure", () => {
    const result = unconfiguredCleanup(2);
    assert.equal(result.configured, false);
    assert.equal(result.failed, 2);
    assert.equal(result.closed, 0);
    assert.equal(result.missing, 0);
  });

  it("reports no failure when there is nothing to close", () => {
    const result = unconfiguredCleanup(0);
    assert.equal(result.failed, 0);
    assert.equal(result.closed, 0);
  });
});
