/**
 * The shared secret behind every SDMS HMAC.
 *
 * It protects the import preview tokens and the student-code rate-limit
 * hashes. Production should set `SDMS_SECRET`; the constant fallback keeps a
 * deployment without it working, and is only safe because it is never used to
 * derive a credential.
 */
const FALLBACK_SECRET = "sdms-dev-secret-change-me";

export function sdmsSecret(): string {
  return process.env.SDMS_SECRET?.trim() || FALLBACK_SECRET;
}
