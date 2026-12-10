/**
 * Which cohort members lose their account when the cohort is deleted.
 *
 * A cohort owns its roster, but an LMS account can outlive one class: a
 * promoted student keeps the history of the class they left, and a member may
 * also be school staff. Only an account with nothing left outside this cohort
 * is removed. The others keep their sign-in and simply lose the membership.
 */
export type CohortAccountState = {
  role: string;
  isAdmin: boolean;
  platformRole: string;
  /** Memberships in any other cohort, active or historical. */
  otherCohortMemberships: number;
  /** School staff rows; a member of staff is never removed with a roster. */
  schoolMemberships: number;
  /** Course.teacherId is required, so a teacher's account cannot be deleted. */
  ownedCourses: number;
  /** AttendanceSession.markedById is required and would block the delete. */
  markedSessions: number;
};

export function accountLeavesWithCohort(account: CohortAccountState): boolean {
  return (
    account.role === "STUDENT" &&
    !account.isAdmin &&
    account.platformRole !== "SUPERUSER" &&
    account.otherCohortMemberships === 0 &&
    account.schoolMemberships === 0 &&
    account.ownedCourses === 0 &&
    account.markedSessions === 0
  );
}
