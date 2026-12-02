"use client";

import { Button } from "@/components/ui/button";
import { Panel, PanelBody, PanelEmpty, PanelHeader, PanelRowLine } from "@/components/ui/panel";
import { CohortDeleteButton } from "@/components/school/cohort-delete";

import type { Cohort } from "./types";

/**
 * The cohorts of the school.
 *
 * A cohort is a class group: one roster, one set of subjects, one year. It is
 * the unit a workbook is imported into and the unit that is promoted to the
 * next year.
 */
export function CohortsTab({ cohorts }: { cohorts: Cohort[] }) {
  return (
    <Panel>
      <PanelHeader
        title={`Cohorts (${cohorts.length})`}
        description="Open a cohort to see its roster and classes, or delete that cohort and its school roster memberships. User accounts remain available for other classes."
      />
      <PanelBody>
        {cohorts.map((cohort: Cohort) => (
          <PanelRowLine key={cohort.id}>
            <div className="min-w-0">
              <p className="text-sm font-medium">{cohort.label}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                {cohort.grade} &bull; {cohort.combination.name} &bull;{" "}
                {cohort.academicYear}/{cohort.academicYear + 1} &bull;{" "}
                {cohort._count.members} students &bull; {cohort._count.courses}{" "}
                courses
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <code className="border border-border bg-secondary px-1.5 py-0.5 font-mono text-xs">
                {cohort.joinCodes[0]?.code ?? "—"}
              </code>
              <Button
                variant="outline"
                size="sm"
                onClick={() => window.location.href = `/admin/cohort/${cohort.id}`}
              >
                Open
              </Button>
              <CohortDeleteButton cohortId={cohort.id} cohortLabel={cohort.label} />
            </div>
          </PanelRowLine>
        ))}
        {cohorts.length === 0 && (
          <PanelEmpty>
            No cohorts yet. Import a spreadsheet to create cohorts.
          </PanelEmpty>
        )}
      </PanelBody>
    </Panel>
  );
}
