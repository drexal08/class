import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { joinCourseSchema } from "../validators";
import {
  classifyJoinCode,
  generateCourseCode,
  generateJoinCode,
  normalizeJoinCode,
} from "./codes";

describe("SDMS join codes", () => {
  it("uses an explicit target prefix and eight unambiguous characters", () => {
    for (const [kind, prefix] of [["SCHOOL", "SCH-"], ["COHORT", "CLS-"], ["COURSE", "CLS-"]] as const) {
      const code = generateJoinCode(kind);
      assert.ok(code.startsWith(prefix));
      assert.equal(code.length, prefix.length + 8);
      assert.match(code.slice(prefix.length), /^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{8}$/);
    }
  });

  it("mints course codes with the prefix its kind uses", () => {
    for (const [kind, prefix] of [["HOMEROOM", "HR-"], ["SUBJECT", "CL-"], ["STREAM", "ST-"]] as const) {
      const code = generateCourseCode(kind);
      assert.ok(code.startsWith(prefix), code);
      assert.equal(code.length, prefix.length + 8);
      assert.match(code.slice(prefix.length), /^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{8}$/);
    }
  });

  it("normalizes user input without accepting a malformed prefix", () => {
    assert.equal(normalizeJoinCode(" sch-abcd 2345 "), "SCH-ABCD2345");
    assert.equal(normalizeJoinCode("CLS-ABCDEFGH"), "CLS-ABCDEFGH");
  });

  it("reserves only the school prefix, so every issued class code resolves to a class", () => {
    const classCodes = [
      generateCourseCode("HOMEROOM"),
      generateCourseCode("SUBJECT"),
      generateCourseCode("STREAM"),
      generateJoinCode("COHORT"),
      "ABC2345",
    ];

    for (const code of classCodes) {
      assert.equal(classifyJoinCode(code), "course", code);
      assert.equal(classifyJoinCode(` ${code.toLowerCase()} `), "course", code);
    }

    assert.equal(classifyJoinCode(generateJoinCode("SCHOOL")), "school");
    assert.equal(classifyJoinCode(" sch-abcd 2345 "), "school");
    assert.equal(classifyJoinCode(""), null);
    assert.equal(classifyJoinCode("   "), null);
  });

  it("accepts every issued class code in the join form", () => {
    for (const code of [
      generateCourseCode("HOMEROOM"),
      generateCourseCode("SUBJECT"),
      generateCourseCode("STREAM"),
      "ABC2345",
    ]) {
      const parsed = joinCourseSchema.safeParse({ code: ` ${code.toLowerCase()} ` });
      assert.equal(parsed.success, true, code);
      if (parsed.success) assert.equal(parsed.data.code, code);
    }
  });
});
