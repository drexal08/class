/**
 * Finds the Firebase accounts that no LMS account claims.
 *
 * A cohort deletion that ran before the cleanup existed removed the database
 * rows and left the sign-in accounts working. The students could still sign
 * in to a class that was gone. Nothing in the database can see those
 * accounts — they are only in Firebase — so this walks the Firebase project
 * and compares it with the accounts the application knows about.
 *
 * The comparison is by UID and by email, because an account can be linked to
 * an LMS row either way:
 *
 * - The row id is the Firebase UID for every imported student.
 * - `AuthIdentity` holds alternate UIDs for accounts that were merged or
 *   re-imported.
 * - The email catches an account whose Firebase UID no longer matches the row
 *   that used to hold it.
 */

/** One Firebase account, reduced to what the comparison needs. */
export type FirebaseUser = {
  uid: string;
  email: string | null;
  disabled: boolean;
};

/** One account the application still knows about. */
export type KnownAccount = {
  /** The LMS row id. */
  id: string;
  email: string;
  /** Alternate Firebase UIDs linked through AuthIdentity. */
  identities: string[];
};

/** Why an account is a candidate for removal. */
export type OrphanReason = "unknown-uid" | "unknown-email";

export type OrphanAccount = {
  uid: string;
  email: string | null;
  reason: OrphanReason;
};

/**
 * The accounts that no LMS row claims.
 *
 * An account is only an orphan when neither its UID nor its email is known.
 * The two checks are independent on purpose: a row whose id is an old UID but
 * whose email still matches keeps its Firebase account, and the other way
 * round.
 */
export function findOrphanAccounts(
  firebaseUsers: FirebaseUser[],
  known: KnownAccount[],
): OrphanAccount[] {
  const knownUids = new Set<string>();
  const knownEmails = new Set<string>();
  for (const account of known) {
    knownUids.add(account.id);
    for (const uid of account.identities) knownUids.add(uid);
    const email = account.email.trim().toLowerCase();
    if (email) knownEmails.add(email);
  }

  const orphans: OrphanAccount[] = [];
  for (const user of firebaseUsers) {
    if (knownUids.has(user.uid)) continue;
    const email = user.email?.trim().toLowerCase() ?? "";
    if (email && knownEmails.has(email)) continue;
    orphans.push({
      uid: user.uid,
      email: user.email,
      reason: email && knownEmails.has(email) ? "unknown-email" : "unknown-uid",
    });
  }
  return orphans;
}

/**
 * The accounts that must never be removed, whatever else is wrong.
 *
 * A superuser, a teacher or a student who still belongs to a class is not an
 * orphan, and the comparison above is a safety net rather than the rule: it
 * works from the application's own view of who exists. This list is the
 * second lock.
 */
export function isProtectedAccount(user: {
  uid: string;
  email: string | null;
}, protectedEmails: string[]): boolean {
  const email = user.email?.trim().toLowerCase();
  if (!email) return false;
  return protectedEmails.some((protectedEmail) => protectedEmail === email);
}
