/**
 * Pure school-scope rules.
 *
 * The guards in `src/lib/sdms/access.ts` resolve the caller's membership
 * inside a school-scoped query and then ask these functions what that
 * membership means. Keeping the decision here means the cross-school cases
 * can be unit-tested without a database or a request context — the same
 * arrangement `src/lib/rules.ts` uses for the course rules.
 *
 * Every membership carries its own `schoolId`, and every decision checks it
 * against the school being acted on. The scoped query already guarantees the
 * match; the check makes it an invariant of the *rule* rather than an
 * accident of the query, so a later change to the query cannot silently
 * widen access.
 *
 * Nothing here imports Prisma, `server-only` or anything else that needs a
 * runtime, so it is safe to import from a test.
 */

/** Mirrors the `SchoolRole` enum: a school admin, or a school teacher. */
export type SchoolRole = "ADMIN" | "TEACHER";

/**
 * The slice of a `SchoolMember` row a decision needs.
 *
 * `schoolId` is the important one: a membership in another school is not a
 * membership here, whatever its role.
 */
export type SchoolMembership = {
  schoolId: string;
  role: SchoolRole;
  status: string;
};

export type ScopeDecision =
  | { allowed: true; isAdmin: boolean }
  | { allowed: false; reason: string };

/**
 * May this membership act inside this school?
 *
 * - No membership, or a membership in a *different* school: refused.
 * - A membership that is not active (pending, suspended, rejected): refused.
 * - A teacher when the action needs an admin: refused.
 */
export function schoolScopeDecision(input: {
  /** The school the caller is trying to act in. */
  targetSchoolId: string;
  /** The caller's membership, if the query found one. */
  membership: SchoolMembership | null;
  /** The action needs the ADMIN role in that school. */
  requireAdmin?: boolean;
}): ScopeDecision {
  const { targetSchoolId, membership } = input;

  if (
    !membership ||
    membership.schoolId !== targetSchoolId ||
    membership.status !== "ACTIVE"
  ) {
    return {
      allowed: false,
      reason: "You are not an active member of this school",
    };
  }

  const isAdmin = membership.role === "ADMIN";
  if (input.requireAdmin && !isAdmin) {
    return { allowed: false, reason: "Only a school admin can do that" };
  }

  return { allowed: true, isAdmin };
}

/**
 * How much of a cohort the caller may reach.
 *
 * - `read` — any active member of the cohort's school.
 * - `owner` — the cohort's owner, or a school admin.
 * - `manager` — the owner, a school admin, or a teacher of one of the
 *   cohort's courses.
 */
export type CohortAccessLevel = "read" | "owner" | "manager";

export function cohortScopeDecision(input: {
  /** The school the cohort belongs to. */
  schoolId: string | null;
  /** The caller's membership in that school. */
  membership: SchoolMembership | null;
  /** The caller owns the cohort. */
  isOwner: boolean;
  /** The caller teaches at least one course in the cohort. */
  teachesInCohort: boolean;
  level: CohortAccessLevel;
}): ScopeDecision {
  const schoolId = input.schoolId;
  if (!schoolId) {
    return {
      allowed: false,
      reason: "You are not an active member of this school",
    };
  }

  const school = schoolScopeDecision({
    targetSchoolId: schoolId,
    membership: input.membership,
  });
  if (!school.allowed) return school;

  const isAdmin = school.isAdmin;
  if (input.level === "owner" && !isAdmin && !input.isOwner) {
    return {
      allowed: false,
      reason: "Only the cohort owner or a school admin can do that",
    };
  }
  if (
    input.level === "manager" &&
    !isAdmin &&
    !input.isOwner &&
    !input.teachesInCohort
  ) {
    return { allowed: false, reason: "Only a teacher of this cohort can do that" };
  }

  return { allowed: true, isAdmin };
}

/**
 * May this caller administer the whole platform?
 *
 * Superusers are the one role that crosses school boundaries on purpose; the
 * school-scoped rules above never grant it.
 */
export function platformScopeDecision(input: {
  platformRole: string | null | undefined;
}): ScopeDecision {
  if (input.platformRole !== "SUPERUSER") {
    return { allowed: false, reason: "Only platform superusers can do that" };
  }
  return { allowed: true, isAdmin: true };
}

/**
 * The school overlay on a class.
 *
 * A school admin may inspect and manage the classes of their own school even
 * when they are not enrolled in them. That overlay is scoped to the class's
 * own school: being an admin of School A says nothing about School B.
 *
 * A class with no school at all — a legacy class, before tenancy existed —
 * has no overlay and is not disabled by this rule.
 */
export function courseSchoolScopeDecision(input: {
  /** The school the class belongs to, or null for a legacy class. */
  schoolId: string | null;
  /** The school is disabled. */
  schoolDisabled: boolean;
  /** The caller's membership in the class's school, if any. */
  membership: SchoolMembership | null;
}): { allowed: true; isSchoolAdmin: boolean } | { allowed: false; reason: string } {
  if (input.schoolDisabled) {
    return { allowed: false, reason: "This school is disabled" };
  }

  const isSchoolAdmin = Boolean(
    input.schoolId &&
      input.membership &&
      input.membership.schoolId === input.schoolId &&
      input.membership.status === "ACTIVE" &&
      input.membership.role === "ADMIN"
  );

  return { allowed: true, isSchoolAdmin };
}
