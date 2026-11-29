import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { authEmailForCode } from "./auth-email";

describe("student number sign-in address", () => {
  it("uses the configured student domain", () => {
    const previous = process.env.NEXT_PUBLIC_STUDENT_EMAIL_DOMAIN;
    process.env.NEXT_PUBLIC_STUDENT_EMAIL_DOMAIN = "Students.Example.ORG";
    try {
      assert.equal(authEmailForCode("AB00123456"), "ab00123456@students.example.org");
    } finally {
      if (previous === undefined) delete process.env.NEXT_PUBLIC_STUDENT_EMAIL_DOMAIN;
      else process.env.NEXT_PUBLIC_STUDENT_EMAIL_DOMAIN = previous;
    }
  });

  it("falls back to the reserved local address when no domain is configured", () => {
    const previous = process.env.NEXT_PUBLIC_STUDENT_EMAIL_DOMAIN;
    delete process.env.NEXT_PUBLIC_STUDENT_EMAIL_DOMAIN;
    try {
      assert.equal(authEmailForCode("AB00123456"), "ab00123456@students.invalid");
    } finally {
      if (previous !== undefined) process.env.NEXT_PUBLIC_STUDENT_EMAIL_DOMAIN = previous;
    }
  });

  it("is case-insensitive and ignores spacing in the number", () => {
    const previous = process.env.NEXT_PUBLIC_STUDENT_EMAIL_DOMAIN;
    process.env.NEXT_PUBLIC_STUDENT_EMAIL_DOMAIN = "students.example.org";
    try {
      assert.equal(authEmailForCode(" ab 00123456 "), authEmailForCode("AB00123456"));
    } finally {
      if (previous === undefined) delete process.env.NEXT_PUBLIC_STUDENT_EMAIL_DOMAIN;
      else process.env.NEXT_PUBLIC_STUDENT_EMAIL_DOMAIN = previous;
    }
  });
});
