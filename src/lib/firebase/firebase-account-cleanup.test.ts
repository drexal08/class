import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  chunks,
  closeAccounts,
  identifiersFor,
  isNotFound,
  type AuthLike,
  type FirebaseAccount,
  type Identifier,
} from "./firebase-account-cleanup";

type Options = {
  users?: Array<{ uid: string }>;
  getUsersThrows?: boolean;
  byUid?: Record<string, string>;
  byEmail?: Record<string, string>;
  lookupError?: (identifier: Identifier) => unknown;
  deleteErrors?: number[];
  deleteThrows?: boolean;
  disableThrows?: string[];
};

function fakeAuth(options: Options = {}) {
  const calls = {
    getUsers: [] as Identifier[][],
    getUser: [] as string[],
    getUserByEmail: [] as string[],
    deleteUsers: [] as string[][],
    updateUser: [] as string[],
    revokeRefreshTokens: [] as string[],
  };

  const auth: AuthLike = {
    async getUsers(identifiers) {
      calls.getUsers.push(identifiers);
      if (options.getUsersThrows) throw new Error("malformed identifier");
      // Which UID each identifier points at, if any.
      const resolvesTo = (identifier: Identifier): string | null => {
        if ("uid" in identifier) {
          return (
            options.byUid?.[identifier.uid] ??
            // With supplied users, a UID identifier that names one of them
            // is a match.
            (options.users?.some((user) => user.uid === identifier.uid)
              ? identifier.uid
              : null)
          );
        }
        return options.byEmail?.[identifier.email] ?? null;
      };
      const matched = identifiers.flatMap((identifier) => {
        const uid = resolvesTo(identifier);
        return uid ? [{ uid }] : [];
      });
      const users = options.users ?? matched;
      // The Admin SDK reports the identifiers that matched nothing rather
      // than throwing, so the fake does the same.
      const notFound = identifiers.filter((identifier) => {
        const uid = resolvesTo(identifier);
        if (!uid) return true;
        return !users.some((user) => user.uid === uid);
      });
      return { users, notFound };
    },
    async getUser(uid) {
      calls.getUser.push(uid);
      const found = options.byUid?.[uid];
      if (found) return { uid: found };
      throw options.lookupError?.({ uid }) ?? notFound();
    },
    async getUserByEmail(email) {
      calls.getUserByEmail.push(email);
      const found = options.byEmail?.[email];
      if (found) return { uid: found };
      throw options.lookupError?.({ email }) ?? notFound();
    },
    async deleteUsers(uids) {
      calls.deleteUsers.push(uids);
      if (options.deleteThrows) throw new Error("delete failed");
      const errors = (options.deleteErrors ?? [])
        .filter((index) => index < uids.length)
        .map((index) => ({ index }));
      return { successCount: uids.length - errors.length, errors };
    },
    async updateUser(uid) {
      calls.updateUser.push(uid);
      if (options.disableThrows?.includes(uid)) throw new Error("disabled");
      return {};
    },
    async revokeRefreshTokens(uid) {
      calls.revokeRefreshTokens.push(uid);
      return {};
    },
  };

  return { auth, calls };
}

function notFound(): Error {
  return Object.assign(new Error("no such user"), { code: "auth/user-not-found" });
}

const account = (overrides: Partial<FirebaseAccount> = {}): FirebaseAccount => ({
  id: "uid-primary",
  email: "student@example.com",
  ...overrides,
});

describe("Firebase account identifiers", () => {
  it("uses the row id, every linked identity and the lower-case email once", () => {
    const identifiers = identifiersFor([
      account({ id: "uid-1", email: "Student@Example.COM", identities: ["uid-2", "uid-1"] }),
      account({ id: "uid-2", email: "STUDENT@example.com" }),
    ]);

    assert.deepEqual(identifiers, [
      { uid: "uid-1" },
      { uid: "uid-2" },
      { email: "student@example.com" },
    ]);
  });

  it("skips a blank email", () => {
    assert.deepEqual(identifiersFor([account({ id: "uid-1", email: "   " })]), [
      { uid: "uid-1" },
    ]);
  });

  it("splits work into fixed-size batches", () => {
    assert.deepEqual(chunks([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);
    assert.deepEqual(chunks([], 2), []);
  });

  it("recognises only the user-not-found code as already closed", () => {
    assert.equal(isNotFound(notFound()), true);
    assert.equal(isNotFound(Object.assign(new Error("x"), { code: "auth/internal-error" })), false);
    assert.equal(isNotFound(new Error("x")), false);
  });
});

describe("closing Firebase accounts", () => {
  it("deletes every resolved UID once, including linked identities", async () => {
    const { auth, calls } = fakeAuth({
      byUid: { "uid-1": "uid-1", "uid-2": "uid-2" },
      byEmail: { "student@example.com": "uid-2" },
    });

    const result = await closeAccounts(auth, [
      account({ id: "uid-1", email: "student@example.com", identities: ["uid-2"] }),
    ]);

    assert.deepEqual(calls.deleteUsers, [["uid-1", "uid-2"]]);
    assert.deepEqual(result, { closed: 2, failed: 0, missing: 0 });
  });

  it("falls back to one lookup at a time and does not fail on an account that is gone", async () => {
    const { auth, calls } = fakeAuth({
      getUsersThrows: true,
      byUid: { "uid-1": "uid-1" },
      byEmail: { "bad@example.com": "uid-bad" },
    });

    const result = await closeAccounts(auth, [
      account({ id: "uid-1", email: "gone@example.com" }),
      account({ id: "uid-2", email: "bad@example.com" }),
    ]);

    assert.equal(calls.getUser.length, 2);
    assert.equal(calls.getUserByEmail.length, 2);
    assert.deepEqual(calls.deleteUsers, [["uid-1", "uid-bad"]]);
    assert.deepEqual(result, { closed: 2, failed: 0, missing: 0 });
  });

  it("counts an account that has no Firebase record at all as missing, not failed", async () => {
    const { auth } = fakeAuth({ byUid: { "uid-1": "uid-1" } });

    const result = await closeAccounts(auth, [
      account({ id: "uid-1", email: "known@example.com" }),
      account({ id: "uid-2", email: "never-existed@example.com" }),
    ]);

    // The account that does not exist has no door to close. It is reported
    // separately so the admin can tell it apart from a deleted account.
    assert.deepEqual(result, { closed: 1, failed: 0, missing: 1 });
  });

  it("counts a lookup that fails for any other reason", async () => {
    const { auth } = fakeAuth({
      getUsersThrows: true,
      lookupError: () => new Error("permission denied"),
    });

    const result = await closeAccounts(auth, [account()]);

    assert.deepEqual(result, { closed: 0, failed: 2, missing: 0 });
  });

  it("disables and revokes a UID that deleteUsers refused", async () => {
    const { auth, calls } = fakeAuth({
      byUid: { "uid-1": "uid-1", "uid-2": "uid-2" },
      deleteErrors: [1],
    });

    const result = await closeAccounts(auth, [
      account({ id: "uid-1", email: "one@example.com" }),
      account({ id: "uid-2", email: "two@example.com" }),
    ]);

    assert.deepEqual(calls.updateUser, ["uid-2"]);
    assert.deepEqual(calls.revokeRefreshTokens, ["uid-2"]);
    assert.deepEqual(result, { closed: 2, failed: 0, missing: 0 });
  });

  it("reports a UID that cannot be deleted or disabled", async () => {
    const { auth } = fakeAuth({
      byUid: { "uid-1": "uid-1", "uid-2": "uid-2" },
      deleteThrows: true,
      disableThrows: ["uid-2"],
    });

    const result = await closeAccounts(auth, [
      account({ id: "uid-1", email: "one@example.com" }),
      account({ id: "uid-2", email: "two@example.com" }),
    ]);

    assert.deepEqual(result, { closed: 1, failed: 1, missing: 0 });
  });

  it("does nothing when the cohort has no accounts", async () => {
    const { auth, calls } = fakeAuth();

    assert.deepEqual(await closeAccounts(auth, []), { closed: 0, failed: 0, missing: 0 });
    assert.equal(calls.getUsers.length, 0);
    assert.equal(calls.deleteUsers.length, 0);
  });

  it("uses the 100/1000 limits of the Admin SDK", async () => {
    // Blank emails keep one identifier per account, so 101 rows mean two
    // getUsers batches without a matching deleteUsers split.
    const accounts = Array.from({ length: 101 }, (_, index) =>
      account({ id: `uid-${index}`, email: "" }),
    );
    const { auth, calls } = fakeAuth({
      users: accounts.map((entry) => ({ uid: entry.id })),
    });

    const result = await closeAccounts(auth, accounts);

    assert.equal(calls.getUsers.length, 2);
    assert.equal(calls.getUsers[0]?.length, 100);
    assert.deepEqual(result, { closed: 101, failed: 0, missing: 0 });
  });
});
