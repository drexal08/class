import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { isCohortOrStreamLabel, subjectStreamSection } from "./subject-groups";

describe("subject stream labels", () => {
  it("keeps cohort grades and stream names out of subject courses", () => {
    const streams = ["Math and Science Stream One", "MS2", "Arts and Humanities"];
    assert.equal(isCohortOrStreamLabel("S4", "S4", "S4", streams), true);
    assert.equal(isCohortOrStreamLabel("Math & Science Stream One", "S4", "S4", streams), true);
    assert.equal(isCohortOrStreamLabel("Biology", "S4", "S4", streams), false);
  });

  it("uses All streams for a subject shared by every stream", () => {
    assert.equal(subjectStreamSection(["MS1", "MS2", "A&H"], ["MS1", "MS2", "A&H"]), "All streams");
    assert.equal(subjectStreamSection(["MS1", "MS2"], ["MS1", "MS2", "A&H"]), "MS1, MS2");
  });
});
