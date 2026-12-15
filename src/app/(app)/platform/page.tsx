import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { PlatformConsole } from "@/components/school/platform-console";
import { getCurrentUser } from "@/lib/auth/session";
import { getHealthReport } from "@/lib/health";
import {
  getPlatformCounts,
  listPlatformAuditEvents,
  listPlatformCohorts,
  listPlatformImports,
  listPlatformUsers,
} from "@/lib/data/platform";
import { listPlatformSchools } from "@/lib/data/school-admin";

export const metadata: Metadata = { title: "Platform console" };
export const dynamic = "force-dynamic";

export default async function PlatformPage() {
  const user = await getCurrentUser();
  if (!user || user.platformRole !== "SUPERUSER") notFound();

  const [schools, counts, users, cohorts, imports, auditEvents, health] =
    await Promise.all([
      listPlatformSchools(),
      getPlatformCounts(),
      listPlatformUsers(),
      listPlatformCohorts(),
      listPlatformImports(),
      listPlatformAuditEvents(),
      getHealthReport(),
    ]);

  // The console draws its own frame: a sticky rail and a full-height panel,
  // so the page must not wrap it in the reading-width container.
  return (
    <PlatformConsole
      schools={schools}
      counts={counts}
      users={users}
      cohorts={cohorts}
      imports={imports}
      auditEvents={auditEvents}
      health={health}
    />
  );
}
