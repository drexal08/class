/**
 * Closes the Firebase sign-in accounts behind LMS accounts.
 *
 * This module deliberately knows nothing about `server-only` or the Admin SDK
 * import cycle: it takes the handful of `Auth` methods it needs, so the
 * batching, the fallbacks and the "already gone is not a failure" rule can be
 * tested with a fake auth. `delete-accounts.ts` supplies the real one.
 */

/** One LMS account and every Firebase UID that can sign into it. */
export type FirebaseAccount = {
  id: string;
  email: string;
  /** Alternate Firebase UIDs linked through AuthIdentity. */
  identities?: string[];
};

export type FirebaseAccountCleanup = {
  /** Whether this deployment has Firebase Admin credentials. */
  configured: boolean;
  /** Accounts deleted, or disabled when deletion itself failed. */
  closed: number;
  /** Accounts that could not be resolved or closed. */
  failed: number;
  /**
   * Accounts that had no Firebase sign-in record at all.
   *
   * A student row can exist without a Firebase account: an import that ran
   * without credentials, or a local identity. There is no door to close, so
   * this is not a failure, but the count is reported so the admin can tell
   * "deleted" from "there was nothing to delete".
   */
  missing: number;
};

export type Identifier = { uid: string } | { email: string };
/** The Admin SDK also reports phone and provider misses, though this helper
 * only submits UID and email identifiers. */
type FoundIdentifier = {
  uid?: string;
  email?: string;
  phoneNumber?: string;
  providerId?: string;
  providerUid?: string;
};

function identifierKey(identifier: FoundIdentifier): string {
  if (identifier.uid) return `uid:${identifier.uid}`;
  if (identifier.email) return `email:${identifier.email}`;
  if (identifier.phoneNumber) return `phone:${identifier.phoneNumber}`;
  if (identifier.providerId || identifier.providerUid) {
    return `provider:${identifier.providerId ?? ""}:${identifier.providerUid ?? ""}`;
  }
  return "unknown:";
}

/** The subset of `firebase-admin/auth` this module calls. */
export type AuthLike = {
  getUsers(
    identifiers: Identifier[],
  ): Promise<{
    users: Array<{ uid: string }>;
    /**
     * The identifiers that matched no account.
     *
     * The Admin SDK reports a missing account here rather than throwing, so
     * this list is how "there was no sign-in account" is told apart from
     * "the lookup failed".
     */
    notFound?: ReadonlyArray<FoundIdentifier>;
  }>;
  getUser(uid: string): Promise<{ uid: string }>;
  getUserByEmail(email: string): Promise<{ uid: string }>;
  deleteUsers(
    uids: string[],
  ): Promise<{ successCount: number; errors: Array<{ index: number }> }>;
  updateUser(uid: string, properties: { disabled: boolean }): Promise<unknown>;
  revokeRefreshTokens(uid: string): Promise<unknown>;
};

export function chunks<T>(items: T[], size: number): T[][] {
  const result: T[][] = [];
  for (let index = 0; index < items.length; index += size) {
    result.push(items.slice(index, index + size));
  }
  return result;
}

export function isNotFound(error: unknown): boolean {
  const code =
    typeof error === "object" && error !== null && "code" in error
      ? String((error as { code?: unknown }).code)
      : "";
  return code === "auth/user-not-found";
}

/** The identifiers that belong to one LMS account. */
export function identifiersForAccount(account: FirebaseAccount): Identifier[] {
  const identifiers: Identifier[] = [];
  for (const uid of [account.id, ...(account.identities ?? [])]) {
    if (uid) identifiers.push({ uid });
  }
  const email = account.email.trim().toLowerCase();
  if (email) identifiers.push({ email });
  return identifiers;
}

export function identifiersFor(accounts: FirebaseAccount[]): Identifier[] {
  const identifiers = new Map<string, Identifier>();
  for (const account of accounts) {
    for (const identifier of identifiersForAccount(account)) {
      const key =
        "uid" in identifier
          ? `uid:${identifier.uid}`
          : `email:${identifier.email}`;
      identifiers.set(key, identifier);
    }
  }
  return [...identifiers.values()];
}

/**
 * Resolves DB accounts to Firebase UIDs, one account at a time.
 *
 * `getUsers` takes at most 100 identifiers and throws on a malformed one. A
 * failed batch falls back to one lookup at a time so a single bad row cannot
 * hide the rest of the cohort.
 *
 * The result is per account, not per identifier: an account is `missing` only
 * when *none* of its identifiers matched, which is the case for a student row
 * that never had a Firebase account. An account whose email is missing but
 * whose UID matched is resolved — the UID is the account.
 */
async function resolveUids(
  auth: AuthLike,
  accounts: FirebaseAccount[],
): Promise<{ uids: Set<string>; failed: number; missing: number }> {
  const uids = new Set<string>();
  let failed = 0;
  let missing = 0;

  const identifiers = identifiersFor(accounts);
  /** Which account each identifier belongs to, so a hit can be credited. */
  const owners = new Map<string, FirebaseAccount>();
  for (const account of accounts) {
    for (const identifier of identifiersForAccount(account)) {
      const key =
        "uid" in identifier
          ? `uid:${identifier.uid}`
          : `email:${identifier.email}`;
      owners.set(key, account);
    }
  }
  /** The accounts that at least one identifier matched. */
  const resolved = new Set<FirebaseAccount>();
  /** The accounts whose lookup failed for a reason other than "not found". */
  const errored = new Set<FirebaseAccount>();

  for (const batch of chunks(identifiers, 100)) {
    try {
      const result = await auth.getUsers(batch);
      for (const user of result.users) uids.add(user.uid);
      // Credit the account for every identifier that matched a user. The SDK
      // lists the misses, so a matched identifier is one that is not in it.
      const missed = new Set((result.notFound ?? []).map(identifierKey));
      for (const identifier of batch) {
        const key = identifierKey(identifier);
        if (missed.has(key)) continue;
        const owner = owners.get(key);
        if (owner) resolved.add(owner);
      }
    } catch {
      // The batch failed as a whole. Look every identifier up on its own so
      // one bad row cannot hide the rest of the cohort.
      for (const identifier of batch) {
        const key = identifierKey(identifier);
        const owner = owners.get(key);
        try {
          const user =
            "uid" in identifier
              ? await auth.getUser(identifier.uid)
              : await auth.getUserByEmail(identifier.email);
          uids.add(user.uid);
          if (owner) resolved.add(owner);
        } catch (error) {
          // A missing account is not a failure: the door is already closed.
          // Anything else is a failure to find out, and the account is
          // neither resolved nor missing.
          if (!isNotFound(error)) {
            failed += 1;
            if (owner) errored.add(owner);
          }
        }
      }
    }
  }

  for (const account of accounts) {
    // An account whose lookup errored is not missing: nobody proved there is
    // no Firebase record for it.
    if (!resolved.has(account) && !errored.has(account)) missing += 1;
  }

  return { uids, failed, missing };
}

/**
 * Deletes resolved UIDs.
 *
 * `deleteUsers` is capped at 1000 UIDs per call. If a delete still fails, the
 * account is disabled and its refresh tokens are revoked — the sign-in door is
 * closed even when Firebase refuses the delete.
 */
async function deleteUids(
  auth: AuthLike,
  uids: string[],
): Promise<{ closed: number; failed: number }> {
  let closed = 0;
  let failed = 0;

  for (const batch of chunks(uids, 1000)) {
    let retry: string[] = [];
    try {
      const result = await auth.deleteUsers(batch);
      closed += result.successCount;
      retry = result.errors
        .map((error) => batch[error.index])
        .filter((uid): uid is string => Boolean(uid));
    } catch {
      retry = batch;
    }

    for (const uid of retry) {
      try {
        await auth.updateUser(uid, { disabled: true });
        await auth.revokeRefreshTokens(uid);
        closed += 1;
      } catch {
        failed += 1;
      }
    }
  }

  return { closed, failed };
}

/** Resolves and closes every account, counting what could not be closed. */
export async function closeAccounts(
  auth: AuthLike,
  accounts: FirebaseAccount[],
): Promise<{ closed: number; failed: number; missing: number }> {
  if (accounts.length === 0) return { closed: 0, failed: 0, missing: 0 };

  const resolved = await resolveUids(auth, accounts);
  const deleted = await deleteUids(auth, [...resolved.uids]);
  return {
    closed: deleted.closed,
    failed: resolved.failed + deleted.failed,
    missing: resolved.missing,
  };
}

/**
 * The result of trying to close accounts without a usable credential.
 *
 * A deployment with no Firebase service account cannot close anything. It
 * must say so: reporting "nothing failed" is what let a cohort be deleted
 * with every one of its students keeping a working sign-in.
 */
export function unconfiguredCleanup(accountCount: number): FirebaseAccountCleanup {
  return {
    configured: false,
    closed: 0,
    failed: accountCount,
    missing: 0,
  };
}
