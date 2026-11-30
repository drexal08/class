"use client";

import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { publishReportCardsAction } from "@/lib/actions/report-card-actions";
import type { ReportCardSettings } from "@/lib/school/report-card";
import { EMPTY_ACTION_STATE, type ActionState } from "@/lib/types";

import type { TermRecord } from "./types";

type Cohort = { id: string; label: string };

/**
 * The switch that opens the cards to the students.
 *
 * A report card is the student's own record of a term, so it stays closed
 * until the school says it is ready. Each cohort is opened for one term at a
 * time.
 */
export function ReportCardPublishing({
  schoolId,
  terms,
  cohorts,
  published,
}: {
  schoolId: string;
  terms: TermRecord[];
  cohorts: Cohort[];
  published: ReportCardSettings["published"];
}) {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(
    publishReportCardsAction,
    EMPTY_ACTION_STATE,
  );
  const [termId, setTermId] = useState(terms[0]?.id ?? "");
  const router = useRouter();

  // The action writes the new list of published cards. The console reads that
  // list from the server, so the page is refreshed to show it.
  useEffect(() => {
    if (state.success) router.refresh();
  }, [state.success, router]);

  return (
    <Panel>
      <PanelHeader
        title="Publishing to students"
        description="Turn on a cohort to let its students open, download and print their own report card for the term. Nothing is published until you do."
      />
      <div className="space-y-4 px-4 py-4">
        <div className="max-w-xs space-y-1.5">
          <Label htmlFor="publish-term">Term</Label>
          <select
            id="publish-term"
            value={termId}
            onChange={(event) => setTermId(event.target.value)}
            className="h-9 w-full border border-input bg-background px-3 text-sm"
          >
            {terms.map((term) => (
              <option key={term.id} value={term.id}>
                {term.name} · {term.academicYear}
              </option>
            ))}
          </select>
        </div>

        {cohorts.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No cohorts yet: a report card belongs to a class.
          </p>
        ) : (
          <ul className="divide-y divide-border">
            {cohorts.map((cohort) => {
              const isOpen = published.some(
                (entry) => entry.cohortId === cohort.id && entry.termId === termId,
              );
              return (
                <li
                  key={cohort.id}
                  className="flex items-center justify-between gap-4 py-2"
                >
                  <span className="text-sm font-medium">{cohort.label}</span>
                  <form action={formAction}>
                    <input type="hidden" name="schoolId" value={schoolId} />
                    <input type="hidden" name="termId" value={termId} />
                    <input type="hidden" name="cohortId" value={cohort.id} />
                    <input
                      type="hidden"
                      name="published"
                      value={isOpen ? "false" : "true"}
                    />
                    <Button
                      type="submit"
                      size="sm"
                      variant={isOpen ? "default" : "outline"}
                      disabled={pending}
                    >
                      {isOpen ? "Published — withdraw" : "Publish"}
                    </Button>
                  </form>
                </li>
              );
            })}
          </ul>
        )}

        {state.error ? (
          <p className="text-sm text-danger" role="alert">
            {state.error}
          </p>
        ) : null}
        {state.success ? (
          <p className="text-sm text-success">Publishing updated.</p>
        ) : null}
      </div>
    </Panel>
  );
}
