import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { readRole, readSignIn, readSignUp } from "./credentials";

function form(values: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.append(key, value);
  return data;
}

describe("readSignIn", () => {
  it("keeps the email and password as typed", () => {
    const result = readSignIn(
      form({ email: "teacher@school.edu", password: "correct horse" }),
    );

    assert.deepEqual(result, {
      email: "teacher@school.edu",
      password: "correct horse",
    });
  });

  it("trims the email so a stray space is not a wrong address", () => {
    const result = readSignIn(
      form({ email: "  teacher@school.edu  ", password: "correct horse" }),
    );

    assert.equal("email" in result && result.email, "teacher@school.edu");
  });

  it("asks for both when one is missing", () => {
    const result = readSignIn(form({ email: "teacher@school.edu" }));

    assert.deepEqual(result, { error: "Enter your email and password" });
  });

  it("does not trim the password, because spaces are part of it", () => {
    const result = readSignIn(
      form({ email: "teacher@school.edu", password: "  spaces  " }),
    );

    assert.equal("password" in result && result.password, "  spaces  ");
  });
});

describe("readSignUp", () => {
  const valid = {
    displayName: "Ada Lovelace",
    email: "ada@school.edu",
    password: "longenough",
    role: "TEACHER",
  };

  it("accepts a teacher", () => {
    const result = readSignUp(form(valid));

    assert.deepEqual(result, {
      displayName: "Ada Lovelace",
      email: "ada@school.edu",
      password: "longenough",
      role: "TEACHER",
    });
  });

  it("rejects a name that is too short", () => {
    const result = readSignUp(form({ ...valid, displayName: "A" }));

    assert.deepEqual(result, { error: "Enter your full name" });
  });

  it("rejects a missing email", () => {
    const result = readSignUp(form({ ...valid, email: "   " }));

    assert.deepEqual(result, { error: "Enter your email address" });
  });

  it("rejects a password under eight characters", () => {
    const result = readSignUp(form({ ...valid, password: "short7c" }));

    assert.deepEqual(result, {
      error: "Password must be at least 8 characters",
    });
  });

  it("accepts a password of exactly eight characters", () => {
    const result = readSignUp(form({ ...valid, password: "12345678" }));

    assert.equal("password" in result && result.password, "12345678");
  });

  it("rejects a role that is not one of the two", () => {
    const result = readSignUp(form({ ...valid, role: "PRINCIPAL" }));

    assert.deepEqual(result, {
      error: "Choose whether you are a teacher or a student",
    });
  });

  it("rejects a missing role", () => {
    const result = readSignUp(form({ ...valid, role: "" }));

    assert.deepEqual(result, {
      error: "Choose whether you are a teacher or a student",
    });
  });
});

describe("readRole", () => {
  it("reads a teacher", () => {
    assert.equal(readRole(form({ role: "TEACHER" })), "TEACHER");
  });

  it("leaves an unknown role out rather than passing it on", () => {
    assert.equal(readRole(form({ role: "PRINCIPAL" })), undefined);
  });

  it("leaves a missing role out", () => {
    assert.equal(readRole(form({})), undefined);
  });
});
