import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { uniquePromotionMemberIds } from "./promotion-selection";

describe("uniquePromotionMemberIds", () => {
  it("keeps each selected roster member once", () => {
    assert.deepEqual(
      uniquePromotionMemberIds(["member-a", "member-b", "member-a", ""]),
      ["member-a", "member-b"],
    );
  });
});
