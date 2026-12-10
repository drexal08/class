import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  findOrphanAccounts,
  isProtectedAccount,
  type FirebaseUser,
  type KnownAccount,
} from "./orphan-accounts";

const firebaseUser = (
  uid: string,
  email: string | null = null,
  disabled = false,
): FirebaseUser => ({ uid, email, disabled });

const known = (
  id: string,
  email: string,
  identities: string[] = [],
): KnownAccount => ({ id, email, identities });

describe("finding orphaned Firebase accounts", () => {
  it("keeps an account whose UID is the row id", () => {
    const orphans = findOrphanAccounts(
      [firebaseUser("uid-1", "student@example.com")],
      [known("uid-1", "student@example.com")],
    );
    assert.deepEqual(orphans, []);
  });

  it("keeps an account linked through an alternate identity", () => {
    const orphans = findOrphanAccounts(
      [firebaseUser("firebase-uid", "student@example.com")],
      [known("row-id", "student@example.com", ["firebase-uid"])],
    );
    assert.deepEqual(orphans, []);
  });

  it("keeps an account that matches only by email", () => {
    const orphans = findOrphanAccounts(
      [firebaseUser("old-firebase-uid", "student@example.com")],
      [known("row-id", "student@example.com")],
    );
    assert.deepEqual(orphans, []);
  });

  it("reports an account that matches nothing", () => {
    const orphans = findOrphanAccounts(
      [firebaseUser("gone-uid", "gone@example.com")],
      [known("uid-1", "student@example.com")],
    );
    assert.deepEqual(orphans, [
      { uid: "gone-uid", email: "gone@example.com", reason: "unknown-uid" },
    ]);
  });

  it("compares emails without case", () => {
    const orphans = findOrphanAccounts(
      [firebaseUser("old-uid", "Student@Example.COM")],
      [known("row-id", "student@example.com")],
    );
    assert.deepEqual(orphans, []);
  });

  it("reports an account with no email when its UID is unknown", () => {
    const orphans = findOrphanAccounts([firebaseUser("gone-uid")], []);
    assert.deepEqual(orphans, [
      { uid: "gone-uid", email: null, reason: "unknown-uid" },
    ]);
  });

  it("does not report the same account twice", () => {
    const orphans = findOrphanAccounts(
      [firebaseUser("gone-uid", "gone@example.com"), firebaseUser("gone-uid", "gone@example.com")],
      [],
    );
    assert.equal(orphans.length, 2);
    assert.deepEqual(
      orphans.map((orphan) => orphan.uid),
      ["gone-uid", "gone-uid"],
    );
  });

  it("keeps every account when the application knows them all", () => {
    const users = Array.from({ length: 49 }, (_, index) =>
      firebaseUser(`uid-${index}`, `student${index}@example.com`),
    );
    const knownAccounts = users.map((user) =>
      known(user.uid, user.email ?? ""),
    );
    assert.deepEqual(findOrphanAccounts(users, knownAccounts), []);
  });
});

describe("protecting accounts from removal", () => {
  it("protects an account whose email is on the list", () => {
    assert.equal(
      isProtectedAccount(
        { uid: "uid-1", email: "admin@example.com" },
        ["admin@example.com"],
      ),
      true,
    );
  });

  it("does not protect an account that is not on the list", () => {
    assert.equal(
      isProtectedAccount(
        { uid: "uid-1", email: "student@example.com" },
        ["admin@example.com"],
      ),
      false,
    );
  });

  it("does not protect an account with no email", () => {
    assert.equal(
      isProtectedAccount({ uid: "uid-1", email: null }, ["admin@example.com"]),
      false,
    );
  });
});
