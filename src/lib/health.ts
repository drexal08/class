import "server-only";

import {
  isDatabaseConfigured,
  isFirebaseAdminConfigured,
  isRealtimeConfigured,
  isStorageConfigured,
} from "@/lib/env";
import type { PlatformHealth } from "@/lib/data/platform-types";

/**
 * The health of the platform.
 *
 * The same report is read by the health endpoint and by the platform
 * console, so what the console shows and what an uptime monitor sees cannot
 * drift apart.
 */
export async function getHealthReport(): Promise<PlatformHealth> {
  const services = {
    database: isDatabaseConfigured(),
    auth: isFirebaseAdminConfigured(),
    storage: isStorageConfigured(),
    realtime: isRealtimeConfigured(),
  };

  if (!services.database) {
    return {
      ok: false,
      reason: "DATABASE_URL is not configured",
      services,
    };
  }

  try {
    const { prisma } = await import("@/lib/prisma");
    await prisma.$queryRaw`SELECT 1`;
  } catch (error) {
    console.error("[health] Database unreachable", error);
    return {
      ok: false,
      reason: "Database unreachable",
      services,
    };
  }

  /**
   * Auth is checked properly, not by the presence of the environment
   * variable.
   *
   * A service account that is present but malformed, expired or from the
   * wrong project reports "auth: true" and then fails every time an account
   * has to be closed. That is how a cohort could be deleted while its
   * students kept their sign-in: the health check said everything was fine.
   * Asking the Admin SDK for one account proves the credential works.
   */
  if (services.auth) {
    services.auth = await firebaseAdminWorks();
  }

  return { ok: true, services };
}

/** Whether the Firebase Admin credential can actually talk to Firebase. */
async function firebaseAdminWorks(): Promise<boolean> {
  try {
    const { getAdminAuth } = await import("@/lib/firebase/admin");
    const auth = await getAdminAuth();
    if (!auth) return false;
    // One lookup is enough: it proves the credential signed a request and
    // that the project answered.
    await auth.listUsers(1);
    return true;
  } catch (error) {
    console.error("[health] Firebase Admin is not usable", error);
    return false;
  }
}
