/**
 * What a platform operator should look at first.
 *
 * The console's front page used to be seven equal counts and seven links that
 * repeated the navigation beside them. Neither answers the only question the
 * page is opened for: is anything wrong?
 *
 * These rules are deliberately conservative. An item appears only when the
 * data already loaded proves it, and the wording says exactly what was
 * counted, so the list never claims more than it knows.
 */

export type AttentionTab = "schools" | "search" | "account-merge";

export type AttentionItem = {
  key: string;
  /** The console panel that fixes it. */
  tab: AttentionTab;
  title: string;
  detail: string;
  /** `warning` means somebody cannot do their job until this is fixed. */
  severity: "warning" | "info";
};

export type AttentionSchool = {
  name: string;
  admins: string[];
  disabled: boolean;
};

export type AttentionAccount = {
  email: string;
  role: string;
  /** Active staff memberships. Students belong through a cohort, not here. */
  schools: string[];
  /** Active cohort memberships. */
  cohorts: string[];
};

/** Names in a sentence, cut short rather than trailing off mid-list. */
function nameList(names: string[], limit = 3): string {
  if (names.length <= limit) return names.join(", ");
  return `${names.slice(0, limit).join(", ")} and ${names.length - limit} more`;
}

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

/** Schools that are switched on but have nobody who can administer them. */
export function schoolsWithoutAdmin(
  schools: AttentionSchool[],
): AttentionSchool[] {
  return schools.filter(
    (school) => !school.disabled && school.admins.length === 0,
  );
}

/**
 * How many addresses appear on more than one account.
 *
 * Case and surrounding space are ignored: the same person signing up twice
 * rarely types the address the same way.
 */
export function duplicateAddressCount(accounts: AttentionAccount[]): number {
  const byEmail = new Map<string, number>();
  for (const account of accounts) {
    const email = account.email.trim().toLowerCase();
    if (!email) continue;
    byEmail.set(email, (byEmail.get(email) ?? 0) + 1);
  }
  return [...byEmail.values()].filter((count) => count > 1).length;
}

export function platformAttention({
  schools,
  accounts,
}: {
  schools: AttentionSchool[];
  accounts: AttentionAccount[];
}): AttentionItem[] {
  const items: AttentionItem[] = [];

  // A school nobody administers cannot approve a teacher, set a term or print
  // a report card. That is the one finding on this page that blocks work.
  const unadministered = schoolsWithoutAdmin(schools);
  if (unadministered.length > 0) {
    items.push({
      key: "school-without-admin",
      tab: "schools",
      severity: "warning",
      title: `${plural(unadministered.length, "school has", "schools have")} no active admin`,
      detail: `${nameList(unadministered.map((school) => school.name))} — nobody there can approve teachers or set up a term.`,
    });
  }

  const disabled = schools.filter((school) => school.disabled);
  if (disabled.length > 0) {
    items.push({
      key: "disabled-schools",
      tab: "schools",
      severity: "info",
      title: `${plural(disabled.length, "school is", "schools are")} switched off`,
      detail: `${nameList(disabled.map((school) => school.name))} — its people cannot sign in to it.`,
    });
  }

  // A student belongs to a school through a cohort, not through a staff
  // membership, so both are checked before calling the account unplaced.
  // Getting this wrong would flag every student on the platform and make the
  // whole list untrustworthy.
  const unplaced = accounts.filter(
    (account) =>
      account.role === "STUDENT" &&
      account.schools.length === 0 &&
      account.cohorts.length === 0,
  );
  if (unplaced.length > 0) {
    items.push({
      key: "student-without-school",
      tab: "search",
      severity: "info",
      title: `${plural(unplaced.length, "student account is", "student accounts are")} in no school or cohort`,
      detail: "They can sign in, but every class list on their dashboard is empty.",
    });
  }

  // The same address on two accounts is how one person ends up with two sets
  // of work. The merge panel exists to join them.
  const duplicated = duplicateAddressCount(accounts);
  if (duplicated > 0) {
    items.push({
      key: "duplicate-accounts",
      tab: "account-merge",
      severity: "info",
      title: `${plural(duplicated, "address is", "addresses are")} on more than one account`,
      detail: "Merging them moves the work onto one account instead of splitting it.",
    });
  }

  return items;
}
