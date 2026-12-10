import "server-only";

import { isFirebaseAdminConfigured } from "@/lib/env";
import { getAdminAuth } from "@/lib/firebase/admin";
import {
  closeAccounts,
  unconfiguredCleanup,
  type FirebaseAccount,
  type FirebaseAccountCleanup,
} from "@/lib/firebase/firebase-account-cleanup";

export type { FirebaseAccount, FirebaseAccountCleanup };

/**
 * Closes the Firebase sign-in doors for these accounts.
 *
 * A deployment without Firebase credentials **cannot** close anything, so it
 * reports every account as a failure rather than quietly succeeding. A
 * cohort deletion reads that failure and refuses to finish: deleting the
 * database rows while leaving the sign-in accounts working is exactly the bug
 * this exists to prevent — the roster disappears and the students can still
 * sign in to a class that is gone.
 *
 * The batching and fallback rules live in `firebase-account-cleanup.ts`, where
 * they are tested without Firebase.
 */
export async function closeFirebaseAccounts(
  accounts: FirebaseAccount[],
): Promise<FirebaseAccountCleanup> {
  const configured = isFirebaseAdminConfigured();
  if (accounts.length === 0) return { configured, closed: 0, failed: 0, missing: 0 };
  if (!configured) {
    // Nothing can be closed without credentials. Reporting zero failures here
    // is what let a cohort be deleted with every sign-in account still live.
    return unconfiguredCleanup(accounts.length);
  }

  const auth = await getAdminAuth();
  if (!auth) return { configured: true, closed: 0, failed: accounts.length, missing: 0 };

  const result = await closeAccounts(auth, accounts);
  return { configured: true, ...result };
}
