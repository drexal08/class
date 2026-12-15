"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";

import { AccountMergeTab } from "@/components/platform/account-merge-tab";
import { AnalyticsTab } from "@/components/platform/analytics-tab";
import { AuditLogViewer } from "@/components/platform/audit-log-viewer";
import { PLATFORM_TABS, type PlatformTab } from "@/components/platform/console-tabs";
import { DataControls } from "@/components/platform/data-controls";
import { GlobalSearch } from "@/components/platform/global-search";
import { ImportHistory } from "@/components/platform/import-history";
import { MigrationRehearsal } from "@/components/platform/migration-rehearsal";
import { OverviewTab } from "@/components/platform/overview-tab";
import { PeopleTab } from "@/components/platform/people-tab";
import { SchoolsTab } from "@/components/platform/schools-tab";
import { SettingsTab } from "@/components/platform/settings-tab";
import { ConsoleSidebar } from "@/components/school/console-sidebar";
import {
  duplicateAddressCount,
  schoolsWithoutAdmin,
} from "@/lib/platform/attention";
import type {
  PlatformAuditRow,
  PlatformCounts,
  PlatformHealth,
  PlatformImportRow,
  PlatformSchoolView,
  PlatformUserRow,
} from "@/lib/data/platform-types";
import type { PlacementCohort } from "@/lib/platform/roster";

/**
 * The platform console.
 *
 * Every panel is loaded by the server and handed over as plain data, so the
 * console never has to ask for what it already knows. The rail is the whole
 * navigation, and each finding on the front page opens the panel that resolves
 * it rather than linking away from the console.
 */
export function PlatformConsole({
  schools,
  counts,
  users,
  cohorts,
  imports,
  auditEvents,
  health,
}: {
  schools: PlatformSchoolView[];
  counts: PlatformCounts;
  users: PlatformUserRow[];
  cohorts: PlacementCohort[];
  imports: PlatformImportRow[];
  auditEvents: PlatformAuditRow[];
  health: PlatformHealth;
}) {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const router = useRouter();
  const searchParams = useSearchParams();

  // The panel lives in the URL, the same way the school console's tabs do, so
  // a link such as `/platform?tab=imports` opens the panel it names instead of
  // dropping the person on Overview.
  const requestedTab = searchParams.get("tab");
  const activeTab: PlatformTab = PLATFORM_TABS.some(
    (tab) => tab.value === requestedTab,
  )
    ? (requestedTab as PlatformTab)
    : "overview";

  const selectTab = (tab: PlatformTab) => {
    const params = new URLSearchParams(searchParams.toString());
    params.set("tab", tab);
    router.push(`/platform?${params.toString()}`);
  };

  const active = PLATFORM_TABS.find((tab) => tab.value === activeTab)!;

  const stats = {
    accounts: counts.accounts,
    schools: counts.schools,
    activeSchools: schools.filter((school) => !school.disabled).length,
    students: counts.students,
    placedStudents: counts.placedStudents,
    unplacedStudents: counts.unplacedStudents,
    teachers: counts.teachers,
    cohorts: counts.cohorts,
    classes: counts.classes,
  };

  /*
   * The two panels that can hold a queue: a school with no admin, and an
   * address sitting on two accounts. The count in the rail means the operator
   * does not have to open each panel to find out whether it needs them.
   */
  const waitingByTab: Partial<Record<PlatformTab, number>> = {
    schools: schoolsWithoutAdmin(
      schools.map((school) => ({
        name: school.name,
        admins: school.admins,
        disabled: school.disabled,
      })),
    ).length,
    "account-merge": duplicateAddressCount(
      users.map((user) => ({
        email: user.email,
        role: user.role,
        schools: user.schools,
        cohorts: user.cohorts,
      })),
    ),
  };

  return (
    <div className="console-ui flex min-h-[calc(100dvh-4rem)] flex-col items-start md:flex-row">
      <ConsoleSidebar
        label="Platform navigation"
        title="Platform"
        items={PLATFORM_TABS.map((tab) => ({
          value: tab.value,
          label: tab.label,
          icon: <tab.icon className="size-4" />,
          count: waitingByTab[tab.value],
        }))}
        active={activeTab}
        onSelect={(value) => selectTab(value as PlatformTab)}
        collapsed={sidebarCollapsed}
        onToggle={() => setSidebarCollapsed((collapsed) => !collapsed)}
      />

      <main className="w-full min-w-0 flex-1 p-4 sm:p-6 lg:p-8">
        <div className="mx-auto max-w-7xl space-y-6">
          <div className="flex flex-col gap-2 border-b border-border pb-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="micro-label">
                Platform console
              </p>
              <h1 className="mt-1 text-2xl font-semibold tracking-tight">
                {active.label}
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                {active.description}
              </p>
            </div>
          </div>

          <div className="space-y-6">
            {activeTab === "overview" ? (
              <OverviewTab
                stats={stats}
                health={health}
                schools={schools}
                users={users}
                onSelect={selectTab}
              />
            ) : null}
            {activeTab === "schools" ? <SchoolsTab schools={schools} /> : null}
            {activeTab === "people" ? (
              <PeopleTab users={users} cohorts={cohorts} />
            ) : null}
            {activeTab === "analytics" ? (
              <AnalyticsTab schools={schools} />
            ) : null}
            {activeTab === "audit" ? (
              <AuditLogViewer events={auditEvents} />
            ) : null}
            {activeTab === "imports" ? (
              <ImportHistory imports={imports} />
            ) : null}
            {activeTab === "migration" ? <MigrationRehearsal /> : null}
            {activeTab === "search" ? <GlobalSearch /> : null}
            {activeTab === "account-merge" ? (
              <AccountMergeTab users={users} />
            ) : null}
            {activeTab === "data" ? <DataControls counts={counts} /> : null}
            {activeTab === "settings" ? <SettingsTab /> : null}
          </div>
        </div>
      </main>
    </div>
  );
}
