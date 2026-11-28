import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { localStudentEmail, localStudentUserId } from "./local-identity";

describe("local student identity", () => {
  it("is stable, case-insensitive and visibly local", () => {
    const first = localStudentUserId("ab 00123456");
    const second = localStudentUserId("AB00123456");
    assert.equal(first, second);
    assert.match(first, /^dev-[a-f0-9]{24}$/);
  });

  it("separates different codes", () => {
    assert.notEqual(localStudentUserId("00123456"), localStudentUserId("00123457"));
  });

  it("uses a reserved, unreachable address for the roster row", () => {
    assert.equal(localStudentEmail("ab 00123456"), "ab00123456@students.invalid");
  });
});
