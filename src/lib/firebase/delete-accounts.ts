import "server-only";

import { isFirebaseAdminConfigured } from "@/lib/env";
import { getAdminAuth } from "@/lib/firebase/admin";
import {
  closeAccounts,
  type FirebaseAccount,
  type FirebaseAccountCleanup,
} from "@/lib/firebase/firebase-account-cleanup";

export type { FirebaseAccount, FirebaseAccountCleanup };

/**
 * Closes the Firebase sign-in doors for these accounts.
 *
 * A deployment without Firebase credentials skips the work; local development
 * identities have no Firebase account to remove. When credentials exist but
 * cannot be used, every account is reported as a failure so the caller can
 * refuse to finish a deletion it cannot complete.
 *
 * The batching and fallback rules live in `firebase-account-cleanup.ts`, where
 * they are tested without Firebase.
 */
export async function closeFirebaseAccounts(
  accounts: FirebaseAccount[],
): Promise<FirebaseAccountCleanup> {
  const configured = isFirebaseAdminConfigured();
  if (accounts.length === 0) return { configured, closed: 0, failed: 0 };
  if (!configured) return { configured: false, closed: 0, failed: 0 };

  const auth = await getAdminAuth();
  if (!auth) return { configured: true, closed: 0, failed: accounts.length };

  const result = await closeAccounts(auth, accounts);
  return { configured: true, ...result };
}
