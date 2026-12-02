import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { categoryPresets, presetRows } from "./category-presets";

describe("report-card gradebook scheme", () => {
  it("uses assessment categories and weights, not Bridge subjects", () => {
    const [preset] = categoryPresets();
    assert.ok(preset);
    assert.deepEqual(presetRows(preset), [
      { name: "CAT", weight: 10 },
      { name: "EUA", weight: 12.5 },
      { name: "GW", weight: 2.5 },
      { name: "MID", weight: 25 },
      { name: "BOT", weight: 25 },
      { name: "EOT", weight: 25 },
    ]);
    assert.equal(presetRows(preset).reduce((sum, row) => sum + row.weight, 0), 100);
  });
});
