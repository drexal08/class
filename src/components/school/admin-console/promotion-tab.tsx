"use client";

import { useActionState, useState } from "react";
import { Calendar, ChevronDown, ChevronUp } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Panel, PanelEmpty, PanelHeader } from "@/components/ui/panel";
import { promoteCohortAction } from "@/lib/actions/promotion-action";
import { EMPTY_ACTION_STATE, type ActionState } from "@/lib/types";

import type { Cohort } from "./types";

/**
 * Promotion.
 *
 * A cohort becomes next year's cohort: the same students, a new year, and
 * the option to keep the homeroom teacher. The members are copied rather than
 * moved, so the old cohort still reads as history.
 */
export function PromotionTab({ cohorts }: { cohorts: Cohort[] }) {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(
    promoteCohortAction,
    EMPTY_ACTION_STATE,
  );
  const [expandedCohortId, setExpandedCohortId] = useState<string | null>(null);

  const sortedCohorts = [...cohorts].sort((a, b) => a.label.localeCompare(b.label));

  return (
    <Panel>
      <PanelHeader
        title="Promote cohorts"
        description="Create the next academic year cohorts by promoting current cohorts. Members are copied idempotently, source members are marked as MOVED, and homeroom enrollments are synced."
      />
      <div className="space-y-4 px-4 py-4">
        {state.error && (
          <div className="border border-destructive/20 bg-destructive/10 p-3 text-sm text-destructive">
            {state.error}
          </div>
        )}
        {state.success && (
          <div className="border border-success/20 bg-success/10 p-3 text-sm text-success">
            Cohort promoted successfully!
          </div>
        )}

        <div className="space-y-4">
          {sortedCohorts.map((cohort) => (
            <div key={cohort.id} className="border border-border">
              <button
                type="button"
                className="flex w-full items-center justify-between p-3 text-left hover:bg-secondary/50"
                aria-expanded={expandedCohortId === cohort.id}
                onClick={() =>
                  setExpandedCohortId(expandedCohortId === cohort.id ? null : cohort.id)
                }
              >
                <div className="flex items-center gap-3">
                  <Calendar className="size-4 text-muted-foreground" />
                  <div>
                    <p className="text-sm font-medium">{cohort.label}</p>
                    <p className="text-xs text-muted-foreground">
                      {cohort.grade} &bull; {cohort.combination.name} &bull;{" "}
                      {cohort.academicYear}/{cohort.academicYear + 1} &bull;{" "}
                      {cohort._count.members} students
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <Badge variant="outline">{cohort.academicYear}</Badge>
                  <span className="text-muted-foreground">→</span>
                  <Badge variant="default">{cohort.academicYear + 1}</Badge>
                  {expandedCohortId === cohort.id ? (
                    <ChevronUp className="size-4" />
                  ) : (
                    <ChevronDown className="size-4" />
                  )}
                </div>
              </button>

              {expandedCohortId === cohort.id && (
                <PromotionForm
                  cohort={cohort}
                  action={formAction}
                  pending={pending}
                  onCancel={() => setExpandedCohortId(null)}
                />
              )}
            </div>
          ))}
          {cohorts.length === 0 && (
            <PanelEmpty>
              No cohorts available to promote. Create a cohort first.
            </PanelEmpty>
          )}
        </div>
      </div>
    </Panel>
  );
}

function PromotionForm({
  cohort,
  action,
  pending,
  onCancel,
}: {
  cohort: Cohort;
  action: (formData: FormData) => void;
  pending: boolean;
  onCancel: () => void;
}) {
  return (
    <form action={action} className="space-y-4 border-t border-border p-4">
      <input type="hidden" name="sourceCohortId" value={cohort.id} />
      <input
        type="hidden"
        name="destinationAcademicYear"
        value={cohort.academicYear + 1}
      />

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor={`dest-label-${cohort.id}`}>Destination Label</Label>
          <Input
            id={`dest-label-${cohort.id}`}
            name="destinationLabel"
            required
            maxLength={120}
            defaultValue={cohort.label}
            placeholder="e.g., S5A, 10B"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor={`dest-grade-${cohort.id}`}>Destination Grade</Label>
          <Input
            id={`dest-grade-${cohort.id}`}
            name="destinationGrade"
            required
            maxLength={20}
            defaultValue={cohort.grade}
            placeholder="e.g., S5, Year 10"
          />
        </div>
      </div>

      <div className="space-y-2">
        <Label htmlFor={`dest-combo-${cohort.id}`}>Combination</Label>
        <Input
          id={`dest-combo-${cohort.id}`}
          name="destinationCombinationId"
          required
          defaultValue={cohort.combination.name}
          placeholder="Combination name"
        />
        <p className="text-xs text-muted-foreground">
          Combination ID (not name). Use the combination short name or ID.
        </p>
      </div>

      <div className="flex items-center gap-2">
        <input
          type="checkbox"
          id={`retain-teacher-${cohort.id}`}
          name="retainHomeroomTeacher"
        />
        <Label htmlFor={`retain-teacher-${cohort.id}`} className="mb-0">
          Retain homeroom teacher (if current cohort has one)
        </Label>
      </div>

      <div className="flex gap-2">
        <Button type="submit" disabled={pending} className="w-full sm:w-auto">
          {pending ? "Promoting…" : `Promote to ${cohort.academicYear + 1}`}
        </Button>
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
