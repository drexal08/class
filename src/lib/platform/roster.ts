/**
 * People and the groups they belong to.
 *
 * An account is a person. A cohort is a group of people in one year of
 * school. They are different records and they are counted differently, so
 * the console must never present a cohort's headcount as a number of
 * accounts, or an account's membership as if it were a cohort.
 *
 * The rules here are pure so they can be tested without a database.
 */

/** One account, as far as placement is concerned. */
export type PlacementAccount = {
  id: string;
  email: string;
  displayName: string | null;
  role: string;
  /** Active staff memberships. Students belong through a cohort, not here. */
  schools: string[];
  /** Active cohort memberships. */
  cohorts: string[];
};

/** One cohort, as far as its people are concerned. */
export type PlacementCohort = {
  id: string;
  label: string;
  grade: string;
  school: string;
  /** Active student memberships in this cohort. */
  members: number;
};

/**
 * Where an account sits.
 *
 * - `placed` — in a cohort, or on a school's staff team.
 * - `unplaced` — a student with no cohort and no school. They can sign in
 *   and see an empty dashboard.
 */
export type Placement = "placed" | "unplaced";

/** Whether an account belongs somewhere. */
export function accountPlacement(account: PlacementAccount): Placement {
  // A student belongs to a school through a cohort, so a cohort membership
  // places them. A teacher belongs through a staff membership. Checking only
  // one of the two would call every student unplaced.
  if (account.schools.length > 0 || account.cohorts.length > 0) return "placed";
  return "unplaced";
}

/** The accounts that belong to no cohort and no school. */
export function unplacedAccounts(
  accounts: PlacementAccount[],
): PlacementAccount[] {
  return accounts.filter(
    (account) =>
      account.role === "STUDENT" && accountPlacement(account) === "unplaced",
  );
}

/**
 * How many accounts sit in each cohort.
 *
 * A person in two cohorts is counted in both: that is what a cohort's
 * headcount means, and the number of cohorts they are in is their business,
 * not the cohort's.
 */
export function cohortHeadcounts(
  accounts: PlacementAccount[],
): Map<string, number> {
  const counts = new Map<string, number>();
  for (const account of accounts) {
    if (account.role !== "STUDENT") continue;
    for (const cohort of account.cohorts) {
      counts.set(cohort, (counts.get(cohort) ?? 0) + 1);
    }
  }
  return counts;
}

/**
 * The cohorts, with the number of students each one actually holds.
 *
 * The number the platform stored on the cohort is not used: it is a count of
 * membership rows, which is not the same thing once an account is in two
 * cohorts or a membership has been left inactive.
 */
export function cohortsWithHeadcounts(
  cohorts: PlacementCohort[],
  accounts: PlacementAccount[],
): Array<PlacementCohort & { headcount: number }> {
  const counts = cohortHeadcounts(accounts);
  return cohorts.map((cohort) => ({
    ...cohort,
    headcount: counts.get(cohort.label) ?? 0,
  }));
}
