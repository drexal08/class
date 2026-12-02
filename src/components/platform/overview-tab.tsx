"use client";

import { ChevronRight } from "lucide-react";

import { Panel, PanelHeader, PanelRowLine, PanelStats, PanelStat } from "@/components/ui/panel";
import { SystemHealth } from "@/components/platform/system-health";
import { PLATFORM_TAB_ICONS, type PlatformTab } from "@/components/platform/console-tabs";
import type { PlatformHealth } from "@/lib/data/platform-types";

/**
 * The console's front page.
 *
 * The quick actions are switches rather than links: every one of them opens a
 * panel that already exists in this console, so there is nowhere for a link
 * to go missing and no page outside the console to fall out of step with it.
 */
const QUICK_ACTIONS: Array<{
  tab: PlatformTab;
  title: string;
  description: string;
}> = [
  {
    tab: "schools",
    title: "Manage the schools",
    description: "Appoint admins, disable a school, add a new one",
  },
  {
    tab: "imports",
    title: "Read the import history",
    description: "Every committed workbook, with what it created and skipped",
  },
  {
    tab: "audit",
    title: "Read the audit log",
    description: "Every recorded action on the platform, newest first",
  },
  {
    tab: "search",
    title: "Search the platform",
    description: "Find a school, an account, a cohort or a class by name",
  },
  {
    tab: "account-merge",
    title: "Merge duplicate accounts",
    description: "Find accounts that belong to the same person and join them",
  },
  {
    tab: "data",
    title: "Remove data",
    description: "Delete accounts, classes or schools, with a typed confirmation",
  },
  {
    tab: "migration",
    title: "Run a migration rehearsal",
    description: "Check the schema against the live database and change nothing",
  },
];

export function OverviewTab({
  stats,
  health,
  onSelect,
}: {
  stats: {
    accounts: number;
    schools: number;
    activeSchools: number;
    students: number;
    teachers: number;
    cohorts: number;
    classes: number;
  };
  health: PlatformHealth;
  onSelect: (tab: PlatformTab) => void;
}) {
  return (
    <div className="space-y-6">
      <Panel>
        <PanelHeader
          title="The platform right now"
          description="Platform-wide totals, including accounts not yet assigned to a school. Refreshed each time the page loads."
        />
        <PanelStats className="lg:grid-cols-4">
          <PanelStat label="Accounts" value={stats.accounts} />
          <PanelStat label="Students" value={stats.students} />
          <PanelStat label="Teachers" value={stats.teachers} />
          <PanelStat label="Schools" value={stats.schools} />
          <PanelStat label="Active" value={stats.activeSchools} />
          <PanelStat label="Cohorts" value={stats.cohorts} />
          <PanelStat label="Classes" value={stats.classes} />
        </PanelStats>
      </Panel>

      <Panel>
        <PanelHeader
          title="Quick actions"
          description="Each one opens a panel in this console."
        />
        <div className="divide-y divide-border">
          {QUICK_ACTIONS.map((action) => {
            const Icon = PLATFORM_TAB_ICONS[action.tab];
            return (
              <PanelRowLine key={action.tab}>
                <button
                  type="button"
                  onClick={() => onSelect(action.tab)}
                  className="group flex min-w-0 flex-1 items-center gap-3 text-left"
                >
                  <Icon className="size-4 shrink-0 text-muted-foreground" />
                  <span className="min-w-0">
                    <span className="block text-sm font-medium group-hover:underline">
                      {action.title}
                    </span>
                    <span className="block text-xs text-muted-foreground">
                      {action.description}
                    </span>
                  </span>
                </button>
                <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
              </PanelRowLine>
            );
          })}
        </div>
      </Panel>

      <SystemHealth initial={health} />
    </div>
  );
}
