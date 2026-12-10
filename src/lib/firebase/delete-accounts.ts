import "server-only";

import type { Auth } from "firebase-admin/auth";

import { isFirebaseAdminConfigured } from "@/lib/env";
import { getAdminAuth } from "@/lib/firebase/admin";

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
  failed: number;
};

type Identifier = { uid: string } | { email: string };

function chunks<T>(items: T[], size: number): T[][] {
  const result: T[][] = [];
  for (let index = 0; index < items.length; index += size) {
    result.push(items.slice(index, index + size));
  }
  return result;
}

function isNotFound(error: unknown): boolean {
  const code =
    typeof error === "object" && error !== null && "code" in error
      ? String((error as { code?: unknown }).code)
      : "";
  return code === "auth/user-not-found";
}

function identifiersFor(accounts: FirebaseAccount[]): Identifier[] {
  const identifiers = new Map<string, Identifier>();
  for (const account of accounts) {
    for (const uid of [account.id, ...(account.identities ?? [])]) {
      if (uid) identifiers.set(`uid:${uid}`, { uid });
    }
    const email = account.email.trim();
    if (email) identifiers.set(`email:${email.toLocaleLowerCase("en")}`, { email });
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
  auth: Auth,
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
 * Deletes the Firebase sign-in accounts behind LMS accounts.
 *
 * `deleteUsers` is capped at 1000 UIDs per call. If a delete still fails, the
 * account is disabled and its refresh tokens are revoked — the sign-in door
 * is closed even when Firebase refuses the delete.
 */
async function deleteUids(auth: Auth, uids: string[]): Promise<{
  closed: number;
  failed: number;
}> {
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

/**
 * Closes the Firebase sign-in doors for these accounts.
 *
 * A deployment without Firebase credentials skips the work; local development
 * identities have no Firebase account to remove. When credentials exist but
 * cannot be used, every account is reported as a failure so the caller can
 * refuse to finish a deletion it cannot complete.
 */
export async function closeFirebaseAccounts(
  accounts: FirebaseAccount[],
): Promise<FirebaseAccountCleanup> {
  const configured = isFirebaseAdminConfigured();
  if (accounts.length === 0) return { configured, closed: 0, failed: 0 };
  if (!configured) return { configured: false, closed: 0, failed: 0 };

  const auth = await getAdminAuth();
  if (!auth) return { configured: true, closed: 0, failed: accounts.length };

  const resolved = await resolveUids(auth, identifiersFor(accounts));
  const deleted = await deleteUids(auth, [...resolved.uids]);
  return {
    configured: true,
    closed: deleted.closed,
    failed: resolved.failed + deleted.failed,
  };
}
