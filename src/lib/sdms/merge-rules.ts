import type { PlatformUserRow } from "@/lib/data/platform-types";

/** Why two accounts were put in the same group. */
export type MergeReason = "Student code" | "Verified email";

/** A group of accounts that may be the same person. */
export type MergeCandidateGroup = {
  key: string;
  reason: MergeReason;
  value: string;
  users: PlatformUserRow[];
};

/**
 * The accounts that may be the same person.
 *
 * The plan is explicit about this: candidates are matched by a verified Google
 * address or by a contact email, and never by name — names collide, codes do
 * not. A school can easily have two students called "Anonymous", and pairing
 * them would fold one person's marks into another's.
 *
 * An address claimed by three or more accounts is a shared contact rather than
 * a person's address, so it is not treated as evidence of anything.
 */
export function findDuplicateGroups(
  users: PlatformUserRow[],
): MergeCandidateGroup[] {
  const groups = new Map<string, MergeCandidateGroup>();

  const add = (reason: MergeReason, value: string, user: PlatformUserRow) => {
    const key = `${reason}:${value.toLowerCase()}`;
    const existing = groups.get(key);
    if (!existing) {
      groups.set(key, { key, reason, value, users: [user] });
      return;
    }
    if (!existing.users.some((member) => member.id === user.id)) {
      existing.users.push(user);
    }
  };

  // The same student number is the same student, whatever else differs.
  for (const user of users) {
    if (user.studentCode) add("Student code", user.studentCode, user);
  }

  // A verified address: the one on a sign-in identity, or the one the student
  // gave for recovery.
  const holders = new Map<string, PlatformUserRow[]>();
  for (const user of users) {
    for (const address of contactAddresses(user)) {
      const list = holders.get(address) ?? [];
      list.push(user);
      holders.set(address, list);
    }
  }

  for (const [address, accounts] of holders) {
    if (accounts.length !== 2) continue;
    add("Verified email", address, accounts[0]);
    add("Verified email", address, accounts[1]);
  }

  return Array.from(groups.values())
    .filter((group) => group.users.length > 1)
    .sort((left, right) => right.users.length - left.users.length);
}

/** The addresses an account can be found by, in lower case. */
function contactAddresses(user: PlatformUserRow): string[] {
  const addresses = new Set<string>();

  const contact = user.contactEmail?.trim().toLowerCase();
  if (contact) addresses.add(contact);

  // The address of an account that signed in with Google or with an email is
  // a real one. The address of a roster account is only a number written in
  // the form of an email, and says nothing about who the person is.
  if (user.authKind !== "CODE") {
    const own = user.email.trim().toLowerCase();
    if (own) addresses.add(own);
  }

  for (const email of user.identityEmails) {
    const address = email.trim().toLowerCase();
    if (address) addresses.add(address);
  }

  return Array.from(addresses);
}

/** What the action needs to know about an account before it merges anything. */
export type MergeSubject = {
  role: string;
  platformRole: string;
  studentCode: string | null;
  archived: boolean;
  /** The account is on a roster right now. */
  onRoster: boolean;
};

/**
 * Why two accounts may not be merged, or `null` when they may.
 *
 * The rule that matters is the student number. Two accounts that are both on
 * a roster, with different numbers, are two different students, and folding
 * one into the other would hand their marks to a stranger and retire a login
 * that works.
 *
 * The exception is a row that has left the roster — a student who was marked
 * absent by a later import, or a roster row that was imported twice with a
 * different number. Nothing is on the roster behind it any more, and the kept
 * account keeps its own number, so folding it in loses no live student.
 */
export function mergeBlocker(input: {
  primary: MergeSubject;
  duplicate: MergeSubject;
}): string | null {
  const { primary, duplicate } = input;

  if (primary.archived || duplicate.archived) {
    return "An archived account cannot be merged";
  }
  if (primary.platformRole === "SUPERUSER" || duplicate.platformRole === "SUPERUSER") {
    return "A superuser account is never merged";
  }
  if (primary.role === "STUDENT" && duplicate.role === "STUDENT") {
    const differentNumbers =
      primary.studentCode &&
      duplicate.studentCode &&
      primary.studentCode !== duplicate.studentCode;
    if (differentNumbers && primary.onRoster && duplicate.onRoster) {
      return "Both accounts are on a roster as different students, with different student numbers, so they cannot be merged";
    }
  }

  return null;
}
