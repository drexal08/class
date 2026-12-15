import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { subjectCoursesForCombination } from "./cohort-join";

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

const courses = [
  { id: "stream-ms1", kind: "STREAM" as const, name: ms1.name, subject: null, section: null, combinationId: ms1.id },
  { id: "math-ms1-ms2", kind: "SUBJECT" as const, name: "Mathematics", subject: "Mathematics", section: "All streams", combinationId: null },
  { id: "physics-ms1", kind: "SUBJECT" as const, name: "Physics", subject: "Physics", section: ms1.name, combinationId: null },
  { id: "geography-ms2", kind: "SUBJECT" as const, name: "Geography", subject: "Geography", section: ms2.name, combinationId: null },
  { id: "english-ms2", kind: "SUBJECT" as const, name: "English", subject: "English", section: null, combinationId: ms2.id },
];

describe("subjects included by a cohort stream join", () => {
  it("includes all-stream and selected-stream subjects, but not another stream's subjects", () => {
    assert.deepEqual(
      subjectCoursesForCombination(courses, ms1).map((course) => course.id),
      ["math-ms1-ms2", "physics-ms1"],
    );
    assert.deepEqual(
      subjectCoursesForCombination(courses, ms2).map((course) => course.id),
      ["math-ms1-ms2", "geography-ms2", "english-ms2"],
    );
  });

  it("matches a short stream alias saved in the section", () => {
    const aliasCourse = {
      id: "course-alias",
      kind: "SUBJECT" as const,
      name: "Chemistry",
      subject: "Chemistry",
      section: "MS1",
      combinationId: null,
    };
    assert.deepEqual(
      subjectCoursesForCombination([aliasCourse], ms1),
      [aliasCourse],
    );
  });

  it("keeps the two Math and Science streams apart despite a shared short name", () => {
    // Both combinations were saved with the same truncated short name, so a
    // matcher that used the short name alone would hand every Math and
    // Science subject to both streams.
    const chemistry = {
      id: "chemistry",
      kind: "SUBJECT" as const,
      name: "Chemistry",
      subject: "Chemistry",
      section: ms1.name,
      combinationId: null,
    };
    assert.deepEqual(
      subjectCoursesForCombination([chemistry], ms1).map((course) => course.id),
      ["chemistry"],
    );
    assert.deepEqual(
      subjectCoursesForCombination([chemistry], ms2).map((course) => course.id),
      [],
    );
  });

  it("matches a course that names both streams", () => {
    const mathematics = {
      id: "mathematics",
      kind: "SUBJECT" as const,
      name: "Mathematics",
      subject: "Mathematics",
      section: `${ms1.name}, ${ms2.name}`,
      combinationId: null,
    };
    assert.deepEqual(
      subjectCoursesForCombination([mathematics], ms1).map((course) => course.id),
      ["mathematics"],
    );
    assert.deepEqual(
      subjectCoursesForCombination([mathematics], ms2).map((course) => course.id),
      ["mathematics"],
    );
  });
});
