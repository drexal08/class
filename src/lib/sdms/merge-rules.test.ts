import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { PlatformUserRow } from "@/lib/data/platform-types";
import { findDuplicateGroups, mergeBlocker } from "./merge-rules";

function account(overrides: Partial<PlatformUserRow> = {}): PlatformUserRow {
  return {
    id: "user-1",
    email: "student@students.invalid",
    displayName: "A Student",
    role: "STUDENT",
    platformRole: "USER",
    studentCode: null,
    authKind: "CODE",
    createdAt: "2026-01-01T00:00:00.000Z",
    identities: [],
    identityEmails: [],
    contactEmail: null,
    schools: [],
    cohorts: [],
    placement: "unplaced",
    enrollments: 0,
    submissions: 0,
    attendanceRecords: 0,
    gradeScores: 0,
    ownedCourses: 0,
    ...overrides,
  };
}

describe("findDuplicateGroups", () => {
  it("does not pair accounts that only share a name", () => {
    const groups = findDuplicateGroups([
      account({ id: "a", displayName: "Anonymous", studentCode: "111" }),
      account({ id: "b", displayName: "Anonymous", studentCode: "222" }),
    ]);

    assert.deepEqual(groups, []);
  });

  it("pairs two accounts that carry the same student number", () => {
    const groups = findDuplicateGroups([
      account({ id: "a", studentCode: "111" }),
      account({ id: "b", studentCode: "111" }),
    ]);

    assert.equal(groups.length, 1);
    assert.equal(groups[0].reason, "Student code");
    assert.deepEqual(
      groups[0].users.map((user) => user.id),
      ["a", "b"],
    );
  });

  it("pairs a Google account with an imported account that kept the same address", () => {
    const groups = findDuplicateGroups([
      account({
        id: "google",
        email: "jane@example.com",
        authKind: "GOOGLE",
        identityEmails: ["jane@example.com"],
      }),
      account({
        id: "imported",
        email: "12345@students.invalid",
        studentCode: "12345",
        contactEmail: "jane@example.com",
      }),
    ]);

    assert.equal(groups.length, 1);
    assert.equal(groups[0].reason, "Verified email");
    assert.equal(groups[0].value, "jane@example.com");
  });

  it("pairs a Google account with a roster account that gave the same address", () => {
    const groups = findDuplicateGroups([
      account({
        id: "google",
        email: "jane@example.com",
        authKind: "GOOGLE",
      }),
      account({
        id: "imported",
        email: "12345@students.invalid",
        studentCode: "12345",
        contactEmail: "jane@example.com",
      }),
    ]);

    assert.equal(groups.length, 1);
    assert.deepEqual(
      groups[0].users.map((user) => user.id),
      ["google", "imported"],
    );
  });

  it("does not pair roster accounts by their synthetic address", () => {
    const groups = findDuplicateGroups([
      account({
        id: "a",
        email: "111@students.invalid",
        studentCode: "111",
        authKind: "CODE",
      }),
      account({
        id: "b",
        email: "222@students.invalid",
        studentCode: "222",
        authKind: "CODE",
        contactEmail: "111@students.invalid",
      }),
    ]);

    assert.deepEqual(groups, []);
  });

  it("pairs two accounts that share a contact address", () => {
    const groups = findDuplicateGroups([
      account({ id: "a", contactEmail: "Shared@Example.com" }),
      account({ id: "b", contactEmail: "shared@example.com" }),
    ]);

    assert.equal(groups.length, 1);
    assert.deepEqual(
      groups[0].users.map((user) => user.id),
      ["a", "b"],
    );
  });

  it("ignores an address that three or more accounts claim", () => {
    const groups = findDuplicateGroups([
      account({ id: "a", contactEmail: "office@school.edu" }),
      account({ id: "b", contactEmail: "office@school.edu" }),
      account({ id: "c", contactEmail: "office@school.edu" }),
    ]);

    assert.deepEqual(groups, []);
  });

  it("ignores an account that only matches itself", () => {
    const groups = findDuplicateGroups([
      account({ id: "a", identityEmails: ["a@students.invalid"] }),
    ]);

    assert.deepEqual(groups, []);
  });
});

describe("mergeBlocker", () => {
  const student = {
    role: "STUDENT",
    platformRole: "USER",
    studentCode: "111",
    archived: false,
    onRoster: true,
  };

  it("allows two accounts with the same student number", () => {
    const blocked = mergeBlocker({
      primary: student,
      duplicate: { ...student },
    });

    assert.equal(blocked, null);
  });

  it("refuses two rostered students with different numbers", () => {
    const blocked = mergeBlocker({
      primary: student,
      duplicate: { ...student, studentCode: "222" },
    });

    assert.match(String(blocked), /different students/);
  });

  it("allows a row that has left the roster to be folded in", () => {
    const blocked = mergeBlocker({
      primary: student,
      duplicate: { ...student, studentCode: "222", onRoster: false },
    });

    assert.equal(blocked, null);
  });

  it("allows a Google account with no student number to be folded in", () => {
    const blocked = mergeBlocker({
      primary: student,
      duplicate: { ...student, studentCode: null },
    });

    assert.equal(blocked, null);
  });

  it("refuses to merge an archived account", () => {
    const blocked = mergeBlocker({
      primary: student,
      duplicate: { ...student, archived: true },
    });

    assert.match(String(blocked), /archived/);
  });

  it("refuses to merge a superuser", () => {
    const blocked = mergeBlocker({
      primary: { ...student, platformRole: "SUPERUSER" },
      duplicate: student,
    });

    assert.match(String(blocked), /superuser/);
  });

  it("allows a teacher into a student account", () => {
    const blocked = mergeBlocker({
      primary: student,
      duplicate: {
        role: "TEACHER",
        platformRole: "USER",
        studentCode: null,
        archived: false,
        onRoster: false,
      },
    });

    assert.equal(blocked, null);
  });
});
