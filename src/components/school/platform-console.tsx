"use client";

import { useState } from "react";

import { AccountMergeTab } from "@/components/platform/account-merge-tab";
import { AnalyticsTab } from "@/components/platform/analytics-tab";
import { AuditLogViewer } from "@/components/platform/audit-log-viewer";
import { PLATFORM_TABS, type PlatformTab } from "@/components/platform/console-tabs";
import { DataControls } from "@/components/platform/data-controls";
import { GlobalSearch } from "@/components/platform/global-search";
import { ImportHistory } from "@/components/platform/import-history";
import { MigrationRehearsal } from "@/components/platform/migration-rehearsal";
import { OverviewTab } from "@/components/platform/overview-tab";
import { SchoolsTab } from "@/components/platform/schools-tab";
import { SettingsTab } from "@/components/platform/settings-tab";
import { ConsoleSidebar } from "@/components/school/console-sidebar";
import type {
  PlatformAuditRow,
  PlatformCounts,
  PlatformHealth,
  PlatformImportRow,
  PlatformSchoolView,
  PlatformUserRow,
} from "@/lib/data/platform-types";

/**
 * The platform console.
 *
 * Every panel is loaded by the server and handed over as plain data, so the
 * console never has to ask for what it already knows. The rail on the left is
 * the whole navigation: there are no pages behind it, which is why every
 * quick action opens a panel here rather than linking somewhere else.
 */
export function PlatformConsole({
  schools,
  counts,
  users,
  imports,
  auditEvents,
  health,
}: {
  schools: PlatformSchoolView[];
  counts: PlatformCounts;
  users: PlatformUserRow[];
  imports: PlatformImportRow[];
  auditEvents: PlatformAuditRow[];
  health: PlatformHealth;
}) {
  const [activeTab, setActiveTab] = useState<PlatformTab>("overview");
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  const active = PLATFORM_TABS.find((tab) => tab.value === activeTab)!;

  const stats = {
    schools: schools.length,
    activeSchools: schools.filter((school) => !school.disabled).length,
    students: schools.reduce((sum, school) => sum + school.studentCount, 0),
    teachers: schools.reduce((sum, school) => sum + school.teacherCount, 0),
    cohorts: schools.reduce((sum, school) => sum + school.cohortCount, 0),
    classes: schools.reduce((sum, school) => sum + school.courseCount, 0),
  };

  return (
    <div className="console-ui flex min-h-[calc(100vh-4rem)] items-start">
      <ConsoleSidebar
        label="Platform navigation"
        title="Platform"
        items={PLATFORM_TABS.map((tab) => ({
          value: tab.value,
          label: tab.label,
          icon: <tab.icon className="size-4" />,
        }))}
        active={activeTab}
        onSelect={(value) => setActiveTab(value as PlatformTab)}
        collapsed={sidebarCollapsed}
        onToggle={() => setSidebarCollapsed((collapsed) => !collapsed)}
        footer={
          <p className="text-center text-xs text-muted-foreground">
            {stats.schools} school{stats.schools === 1 ? "" : "s"} ·{" "}
            {stats.students.toLocaleString()} students
          </p>
        }
      />

      <main className="min-w-0 flex-1 p-4 sm:p-6 lg:p-8">
        <div className="mx-auto max-w-7xl space-y-6">
          <div className="flex flex-col gap-2 border-b border-border pb-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.08em] text-muted-foreground">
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
              <OverviewTab stats={stats} health={health} onSelect={setActiveTab} />
            ) : null}
            {activeTab === "schools" ? <SchoolsTab schools={schools} /> : null}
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
