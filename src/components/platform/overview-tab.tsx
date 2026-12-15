"use client";

import { ChevronRight } from "lucide-react";

import { Panel, PanelHeader } from "@/components/ui/panel";
import { SystemHealth } from "@/components/platform/system-health";
import type { PlatformTab } from "@/components/platform/console-tabs";
import { platformAttention } from "@/lib/platform/attention";
import type {
  PlatformHealth,
  PlatformSchoolView,
  PlatformUserRow,
} from "@/lib/data/platform-types";

/**
 * The console's front page.
 *
 * It answers one question — is anything wrong? — and then gets out of the
 * way. The totals are one line of inventory rather than seven tiles, because
 * a superuser does not open the console to count accounts. The seven links
 * that used to sit here repeated the navigation immediately to their left, so
 * they are gone; the rail is the navigation.
 */
export function OverviewTab({
  stats,
  health,
  schools,
  users,
  onSelect,
}: {
  stats: {
    accounts: number;
    schools: number;
    activeSchools: number;
    students: number;
    placedStudents: number;
    unplacedStudents: number;
    teachers: number;
    cohorts: number;
    classes: number;
  };
  health: PlatformHealth;
  schools: PlatformSchoolView[];
  users: PlatformUserRow[];
  onSelect: (tab: PlatformTab) => void;
}) {
  const attention = platformAttention({
    schools: schools.map((school) => ({
      name: school.name,
      admins: school.admins,
      disabled: school.disabled,
    })),
    accounts: users.map((user) => ({
      email: user.email,
      role: user.role,
      schools: user.schools,
      cohorts: user.cohorts,
    })),
  });

  return (
    <div className="space-y-6">
      <Panel>
        <PanelHeader
          title="The platform right now"
          description="Platform-wide totals, including accounts not yet assigned to a school."
        />
        <p className="px-4 pb-4 text-sm text-muted-foreground sm:px-5">
          <span className="font-semibold tabular-nums text-foreground">
            {stats.accounts}
          </span>{" "}
          {stats.accounts === 1 ? "account" : "accounts"} ·{" "}
          <span className="font-semibold tabular-nums text-foreground">
            {stats.students}
          </span>{" "}
          {stats.students === 1 ? "student" : "students"} (
          {stats.placedStudents} in a cohort, {stats.unplacedStudents} not
          placed) ·{" "}
          <span className="font-semibold tabular-nums text-foreground">
            {stats.teachers}
          </span>{" "}
          {stats.teachers === 1 ? "teacher" : "teachers"} ·{" "}
          <span className="font-semibold tabular-nums text-foreground">
            {stats.activeSchools}
          </span>{" "}
          of {stats.schools} {stats.schools === 1 ? "school" : "schools"} active ·{" "}
          <span className="font-semibold tabular-nums text-foreground">
            {stats.cohorts}
          </span>{" "}
          {stats.cohorts === 1 ? "cohort" : "cohorts"} ·{" "}
          <span className="font-semibold tabular-nums text-foreground">
            {stats.classes}
          </span>{" "}
          {stats.classes === 1 ? "class" : "classes"}
        </p>
      </Panel>

      <Panel>
        <PanelHeader
          title="Needs attention"
          description="Read from the data already loaded on this page. Each row opens the panel that resolves it."
        />
        {attention.length === 0 ? (
          <p className="px-4 pb-4 text-sm text-muted-foreground sm:px-5">
            Nothing is waiting on you.
          </p>
        ) : (
          <div className="divide-y divide-border">
            {attention.map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => onSelect(item.tab as PlatformTab)}
                className="group flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-secondary/40 sm:px-5"
              >
                <span
                  aria-hidden
                  className={
                    item.severity === "warning"
                      ? "size-2 shrink-0 rounded-full bg-warning"
                      : "size-2 shrink-0 rounded-full bg-muted-foreground/40"
                  }
                />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium group-hover:underline">
                    {item.title}
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    {item.detail}
                  </span>
                </span>
                <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
              </button>
            ))}
          </div>
        )}
      </Panel>

      <SystemHealth initial={health} />
    </div>
  );
}
