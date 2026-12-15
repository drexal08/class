import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  reportStreamLabel,
  reportStreamOptions,
  shortStreamList,
  streamShortLabel,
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

  it("uses the familiar aliases when imported names are truncated", () => {
    assert.equal(reportStreamLabel(ms1), "MS1");
    assert.equal(reportStreamLabel(ms2), "MS2");
  });

  it("recognizes the aliases when a workbook uses an ampersand", () => {
    assert.equal(
      reportStreamLabel({
        id: "ms1-ampersand",
        name: "Math & Science Stream One",
        shortName: "Math & Science Str",
      }),
      "MS1",
    );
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

describe("short stream labels on a class row", () => {
  it("writes the Math and Science streams as MS1 and MS2", () => {
    assert.equal(streamShortLabel("Math and Science Stream One"), "MS1");
    assert.equal(streamShortLabel("Math and Science Stream Two"), "MS2");
  });

  it("recognizes the aliases when a workbook uses an ampersand", () => {
    assert.equal(streamShortLabel("Math & Science Stream One"), "MS1");
  });

  it("leaves a stream with no familiar alias alone", () => {
    assert.equal(streamShortLabel("Arts and Humanities"), "Arts and Humanities");
  });

  it("shortens every stream in a class's section", () => {
    assert.equal(
      shortStreamList("Math and Science Stream One, Math and Science Stream Two"),
      "MS1, MS2",
    );
  });

  it("keeps a class taken by one stream short", () => {
    assert.equal(shortStreamList("Math and Science Stream One"), "MS1");
  });

  it("keeps the all-streams label as it is", () => {
    // "All streams" is not a stream name; it carries its meaning in full.
    assert.equal(shortStreamList("All streams"), "All streams");
  });

  it("shortens only the streams in a mixed section", () => {
    assert.equal(
      shortStreamList("Math and Science Stream Two, Arts and Humanities"),
      "MS2, Arts and Humanities",
    );
  });

  it("has nothing to say when a class has no section", () => {
    assert.equal(shortStreamList(null), null);
    assert.equal(shortStreamList("   "), null);
  });
});
