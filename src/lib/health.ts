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
    return { ok: true, services };
  } catch (error) {
    console.error("[health] Database unreachable", error);
    return {
      ok: false,
      reason: "Database unreachable",
      services,
    };
  }
}
