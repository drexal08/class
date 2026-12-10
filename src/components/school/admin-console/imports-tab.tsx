"use client";

import Link from "next/link";
import { useState } from "react";

import { CohortImport } from "@/components/cohort/cohort-import";
import { ImportHistory } from "@/components/school/import-history";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Panel, PanelBody, PanelEmpty, PanelHeader, PanelRowLine } from "@/components/ui/panel";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { reportStreamLabel } from "@/lib/school/report-streams";
import type { ImportReadiness } from "@/lib/sdms/import-target";

import type { Cohort } from "./types";

/**
 * Imports.
 *
 * The workbook uploader sits above the cohorts it can write into, and the
 * history of what each import did sits below, because the question after an
 * import is always "what did it change?".
 */
export function ImportsTab({
  schoolId,
  cohorts,
  importReadiness,
}: {
  schoolId: string;
  cohorts: Cohort[];
  importReadiness: ImportReadiness;
}) {
  const [historyCohortId, setHistoryCohortId] = useState("");
  const selectedCohortId = historyCohortId || cohorts[0]?.id || "";

  return (
    <div className="space-y-6">
      <CohortImport schoolId={schoolId} readiness={importReadiness} />

      <Panel>
        <PanelHeader
          title="Cohorts in this school"
          description="Open a cohort to import a single class workbook or review its roster."
        />
        {cohorts.length === 0 ? (
          <PanelEmpty>
            No cohorts yet. The first workbook you import creates them.
          </PanelEmpty>
        ) : (
          <PanelBody>
            {cohorts.map((cohort) => (
              <PanelRowLine key={cohort.id}>
                <div className="min-w-0">
                  <p className="text-sm font-medium">{cohort.label}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {cohort.grade} &bull;{" "}
                    <span title={cohort.combinations.map((combination) => combination.name).join(", ")}>
                      {cohort.combinations.map((combination) => reportStreamLabel(combination)).join(", ")}
                    </span>{" "}&bull;{" "}
                    {cohort.academicYear}/{cohort.academicYear + 1} &bull;{" "}
                    {cohort._count.members} students
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <code className="border border-border bg-secondary px-1.5 py-0.5 font-mono text-xs">
                    {cohort.joinCodes[0]?.code ?? "—"}
                  </code>
                  <Button asChild variant="outline" size="sm">
                    <Link href={`/admin/cohort/${cohort.id}`}>Open</Link>
                  </Button>
                </div>
              </PanelRowLine>
            ))}
          </PanelBody>
        )}
      </Panel>

      {selectedCohortId && (
        <div className="space-y-3">
          {cohorts.length > 1 && (
            <div className="flex items-center gap-3">
              <Label htmlFor="import-history-cohort" className="whitespace-nowrap">
                History for
              </Label>
              <Select
                value={selectedCohortId}
                onValueChange={setHistoryCohortId}
              >
                <SelectTrigger id="import-history-cohort" className="w-64">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {cohorts.map((cohort) => (
                    <SelectItem key={cohort.id} value={cohort.id}>
                      {cohort.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          <ImportHistory key={selectedCohortId} cohortId={selectedCohortId} />
        </div>
      )}
    </div>
  );
}
