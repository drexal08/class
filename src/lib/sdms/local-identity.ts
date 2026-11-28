import { createHash } from "node:crypto";

function normalizeCode(code: string): string {
  return code.trim().replace(/\s+/g, "").toUpperCase();
}

/**
 * Stable local identity for a student when Firebase Admin is not configured.
 *
 * Development deployments need the roster to import even though no real auth
 * account can be created. Deriving the id from the student code keeps repeated
 * imports idempotent; the `dev-` prefix keeps these rows visibly distinct from
 * Firebase UIDs.
 */
export function localStudentUserId(code: string): string {
  const hash = createHash("sha256")
    .update(normalizeCode(code))
    .digest("hex")
    .slice(0, 24);
  return `dev-${hash}`;
}

/**
 * Placeholder address for a locally imported student.
 *
 * `User.email` is required and unique, so the roster needs one even when no
 * mailbox exists. The reserved `.invalid` TLD guarantees the address can never
 * receive mail or collide with a real sign-in address.
 */
export function localStudentEmail(code: string): string {
  return `${normalizeCode(code).toLowerCase()}@students.invalid`;
}
