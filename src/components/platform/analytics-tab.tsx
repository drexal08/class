"use client";

import { Panel, PanelHeader, PanelRowLine, PanelStats, PanelStat } from "@/components/platform/panel";
import { Badge } from "@/components/ui/badge";
import type { PlatformSchoolView } from "@/lib/data/platform-types";

/** How the schools on the platform compare, side by side. */
export function AnalyticsTab({ schools }: { schools: PlatformSchoolView[] }) {
  const totals = schools.reduce(
    (sum, school) => ({
      students: sum.students + school.studentCount,
      teachers: sum.teachers + school.teacherCount,
      cohorts: sum.cohorts + school.cohortCount,
      classes: sum.classes + school.courseCount,
    }),
    { students: 0, teachers: 0, cohorts: 0, classes: 0 },
  );

  return (
    <div className="space-y-6">
      <Panel>
        <PanelHeader
          title="Across every school"
          description="The same figures the overview shows, gathered in one place."
        />
        <PanelStats>
          <PanelStat label="Students" value={totals.students} />
          <PanelStat label="Teachers" value={totals.teachers} />
          <PanelStat label="Cohorts" value={totals.cohorts} />
          <PanelStat label="Classes" value={totals.classes} />
        </PanelStats>
      </Panel>

      <Panel>
        <PanelHeader
          title="School by school"
          description="Each row is one school, with what it holds."
        />
        <div className="divide-y divide-border">
          {schools.map((school) => (
            <PanelRowLine key={school.id}>
              <div className="min-w-0">
                <p className="text-sm font-medium">{school.name}</p>
                <p className="text-xs text-muted-foreground">
                  {school.studentCount} students · {school.teacherCount} staff ·{" "}
                  {school.cohortCount} cohorts · {school.courseCount} classes
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <Badge variant={school.disabled ? "danger" : "success"}>
                  {school.disabled ? "Disabled" : "Active"}
                </Badge>
                {school.isLegacy ? (
                  <Badge variant="outline">Legacy</Badge>
                ) : null}
              </div>
            </PanelRowLine>
          ))}
        </div>
      </Panel>
    </div>
  );
}
