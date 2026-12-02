import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { namesStronglyMatch } from "./name-match";

describe("Google profile and imported student name matching", () => {
  it("matches the same name despite case, punctuation and accents", () => {
    assert.equal(namesStronglyMatch("Émilie Uwase Karake", "EMILIE-UWASE KARAKE"), true);
  });

  it("matches when two of three name parts agree", () => {
    assert.equal(namesStronglyMatch("Emily Uwase Karake", "Emily Karake"), true);
  });

  it("does not match accounts that share only one common name", () => {
    assert.equal(namesStronglyMatch("Emily Uwase Karake", "Emily Niyonzima"), false);
  });

  it("requires at least two substantial name parts", () => {
    assert.equal(namesStronglyMatch("A. Smith", "A. Smith"), false);
    assert.equal(namesStronglyMatch("Ada M. Lovelace", "Ada Lovelace"), true);
  });
});
