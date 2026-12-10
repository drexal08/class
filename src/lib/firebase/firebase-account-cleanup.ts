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
};

export type Identifier = { uid: string } | { email: string };

/** The subset of `firebase-admin/auth` this module calls. */
export type AuthLike = {
  getUsers(
    identifiers: Identifier[],
  ): Promise<{ users: Array<{ uid: string }> }>;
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

export function identifiersFor(accounts: FirebaseAccount[]): Identifier[] {
  const identifiers = new Map<string, Identifier>();
  for (const account of accounts) {
    for (const uid of [account.id, ...(account.identities ?? [])]) {
      if (uid) identifiers.set(`uid:${uid}`, { uid });
    }
    const email = account.email.trim().toLowerCase();
    if (email) identifiers.set(`email:${email}`, { email });
  }
  return [...identifiers.values()];
}

/**
 * Resolves DB accounts to Firebase UIDs.
 *
 * `getUsers` takes at most 100 identifiers and throws on a malformed one. A
 * failed batch falls back to one lookup at a time so a single bad row cannot
 * hide the rest of the cohort. An identifier that no longer exists is not a
 * failure: the door is already closed.
 */
async function resolveUids(
  auth: AuthLike,
  identifiers: Identifier[],
): Promise<{ uids: Set<string>; failed: number }> {
  const uids = new Set<string>();
  let failed = 0;

  for (const batch of chunks(identifiers, 100)) {
    try {
      const result = await auth.getUsers(batch);
      for (const user of result.users) uids.add(user.uid);
    } catch {
      for (const identifier of batch) {
        try {
          const user =
            "uid" in identifier
              ? await auth.getUser(identifier.uid)
              : await auth.getUserByEmail(identifier.email);
          uids.add(user.uid);
        } catch (error) {
          if (!isNotFound(error)) failed += 1;
        }
      }
    }
  }

  return { uids, failed };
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
): Promise<{ closed: number; failed: number }> {
  if (accounts.length === 0) return { closed: 0, failed: 0 };

  const resolved = await resolveUids(auth, identifiersFor(accounts));
  const deleted = await deleteUids(auth, [...resolved.uids]);
  return {
    closed: deleted.closed,
    failed: resolved.failed + deleted.failed,
  };
}
