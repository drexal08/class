import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  reportStreamLabel,
  reportStreamOptions,
  studentsInStream,
} from "./report-streams";

const ms1 = {
  id: "ms1",
  name: "Math and Science Stream One",
  shortName: "Math and Science Str",
};
const ms2 = {
  id: "ms2",
  name: "Math and Science Stream Two",
  shortName: "Math and Science Str",
};
const arts = {
  id: "arts",
  name: "Arts and Humanities",
  shortName: "Arts and Humanities",
};
const short = { id: "short", name: "Math and Science Stream One", shortName: "MS1" };

describe("report stream options", () => {
  it("lists every stream when no class is chosen", () => {
    const options = reportStreamOptions(
      [
        { id: "s4", combinations: [ms1, ms2, arts] },
        { id: "s5", combinations: [arts, short] },
      ],
      "",
    );
    assert.deepEqual(
      options.map((stream) => stream.id),
      ["arts", "ms1", "short", "ms2"],
    );
  });

  it("narrows to the chosen class", () => {
    const options = reportStreamOptions(
      [
        { id: "s4", combinations: [ms1, arts] },
        { id: "s5", combinations: [ms2] },
      ],
      "s5",
    );
    assert.deepEqual(options.map((stream) => stream.id), ["ms2"]);
  });

  it("deduplicates a stream shared by two classes", () => {
    const options = reportStreamOptions(
      [
        { id: "s4", combinations: [arts] },
        { id: "s5", combinations: [arts] },
      ],
      "",
    );
    assert.equal(options.length, 1);
    assert.equal(options[0]?.id, "arts");
  });
});

describe("report stream labels", () => {
  it("keeps a short name that adds information", () => {
    assert.equal(reportStreamLabel(short), "MS1");
  });

  it("falls back to the full name when the short name is a truncation", () => {
    assert.equal(reportStreamLabel(ms1), "Math and Science Stream One");
    assert.equal(reportStreamLabel(ms2), "Math and Science Stream Two");
  });

  it("uses the full name when there is no short name", () => {
    assert.equal(
      reportStreamLabel({ id: "x", name: "Arts and Humanities" }),
      "Arts and Humanities",
    );
  });
});

describe("students in a stream", () => {
  const students = [
    { id: "a", combinationId: "ms1" },
    { id: "b", combinationId: "arts" },
    { id: "c", combinationId: null },
  ];

  it("keeps everybody when no stream is chosen", () => {
    assert.deepEqual(studentsInStream(students, ""), students);
  });

  it("keeps only the chosen stream", () => {
    assert.deepEqual(
      studentsInStream(students, "arts").map((student) => student.id),
      ["b"],
    );
  });
});
