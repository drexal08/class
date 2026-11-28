import "server-only";

import { isDevAuthEnabled } from "@/lib/env";
import { getAdminAuth } from "@/lib/firebase/admin";
import { importReadiness, type ImportReadiness } from "@/lib/sdms/import-target";

/**
 * Whether this deployment can create student accounts right now.
 *
 * The check asks Firebase Admin for a working auth handle rather than
 * reading the environment variables, so a malformed service account reads as
 * "not configured" everywhere instead of only in the upload route.
 */
export async function currentImportReadiness(): Promise<ImportReadiness> {
  const adminAuth = await getAdminAuth();
  return importReadiness({
    firebaseAdmin: Boolean(adminAuth),
    studentEmailDomain: Boolean(process.env.NEXT_PUBLIC_STUDENT_EMAIL_DOMAIN),
    devAuth: isDevAuthEnabled(),
  });
}
