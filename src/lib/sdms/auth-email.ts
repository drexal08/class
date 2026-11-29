import { studentAuthEmail } from "@/lib/sdms/import-normalization";
import { localStudentEmail } from "@/lib/sdms/local-identity";

/**
 * The sign-in address a student number resolves to.
 *
 * A number only works if the account behind it still carries the matching
 * address, so this is the one definition of that mapping. Deployments without
 * a student domain fall back to the reserved local address.
 */
export function authEmailForCode(code: string): string {
  const domain = process.env.NEXT_PUBLIC_STUDENT_EMAIL_DOMAIN?.trim();
  return domain ? studentAuthEmail(code, domain) : localStudentEmail(code);
}
