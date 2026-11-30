"use client";

import { useActionState, useEffect, useState } from "react";
import { Calendar, ChevronDown, ChevronUp, Loader2 } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Panel, PanelEmpty, PanelHeader } from "@/components/ui/panel";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { promoteCohortAction } from "@/lib/actions/promotion-action";
import { EMPTY_ACTION_STATE, type ActionState } from "@/lib/types";

import type { Cohort, Combination } from "./types";

/** One student on a cohort's roster. */
type RosterStudent = {
  id: string;
  name: string;
  code: string | null;
};

/**
 * Promotion.
 *
 * A cohort becomes next year's cohort: the same students, a new year, and
 * the option to keep the homeroom teacher. The members are copied rather than
 * moved, so the old cohort still reads as history.
 *
 * Not everybody moves. A class moves on with the students who are going with
 * it, and the ones who are repeating a year stay where they are, so the
 * teacher picks the students before the cohort is promoted. The roster is
 * fetched when the cohort is opened rather than carried in the console's
 * props, because a school may have thousands of students.
 */
export function PromotionTab({
  cohorts,
  combinations,
}: {
  cohorts: Cohort[];
  combinations: Combination[];
}) {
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
        description="Create the next academic year cohorts by promoting current cohorts. Choose the students who move on — the ones left behind stay on the old roster — and the homeroom teacher can be carried across."
      />
      <div className="space-y-4 px-4 py-4">
        {state.error && (
          <div className="border border-destructive/20 bg-destructive/10 p-3 text-sm text-destructive">
            {state.error}
          </div>
        )}
        {state.success && (
          <div className="border border-success/20 bg-success/10 p-3 text-sm text-success">
            {state.message ?? "Cohort promoted successfully!"}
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
                  <span className="text-muted-foreground">&rarr;</span>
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
                  combinations={combinations}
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
  combinations,
  action,
  pending,
  onCancel,
}: {
  cohort: Cohort;
  combinations: Combination[];
  action: (formData: FormData) => void;
  pending: boolean;
  onCancel: () => void;
}) {
  const [students, setStudents] = useState<RosterStudent[] | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/admin/cohort/${cohort.id}/students`)
      .then(async (response) => {
        const data = await response.json().catch(() => null);
        if (!response.ok || !Array.isArray(data)) {
          throw new Error(
            (data as { error?: string } | null)?.error ??
              "The roster could not be loaded.",
          );
        }
        return data as RosterStudent[];
      })
      .then((roster) => {
        if (cancelled) return;
        setStudents(roster);
        // Everyone starts selected: a class usually moves on as a whole, and
        // the teacher unticks the students who are repeating a year.
        setSelected(new Set(roster.map((student) => student.id)));
        setLoadError("");
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setStudents([]);
        setLoadError(
          error instanceof Error ? error.message : "The roster could not be loaded.",
        );
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [cohort.id]);

  function toggle(studentId: string) {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(studentId)) next.delete(studentId);
      else next.add(studentId);
      return next;
    });
  }

  const roster = students ?? [];
  const selectedCount = roster.filter((student) => selected.has(student.id)).length;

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
        <Select name="destinationCombinationId" defaultValue={cohort.combination.id}>
          <SelectTrigger id={`dest-combo-${cohort.id}`}>
            <SelectValue placeholder="Choose the stream for the new cohort" />
          </SelectTrigger>
          <SelectContent>
            {combinations.map((combination) => (
              <SelectItem key={combination.id} value={combination.id}>
                {combination.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p className="text-xs text-muted-foreground">
          The stream the promoted cohort belongs to.
        </p>
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <Label>Students who move on</Label>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setSelected(new Set(roster.map((student) => student.id)))}
              disabled={loading || roster.length === 0}
            >
              Select all
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setSelected(new Set())}
              disabled={loading || selectedCount === 0}
            >
              Clear
            </Button>
          </div>
        </div>

        {loading ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" aria-hidden />
            Loading the roster&hellip;
          </p>
        ) : loadError ? (
          <p className="text-sm text-destructive">{loadError}</p>
        ) : roster.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            This cohort has no students on its roster.
          </p>
        ) : (
          <>
            <p className="text-xs text-muted-foreground">
              {selectedCount} of {roster.length} selected. The students left
              unticked stay on {cohort.label}.
            </p>
            <ul className="max-h-64 space-y-1 overflow-y-auto rounded-md border border-border p-2">
              {roster.map((student) => (
                <li key={student.id}>
                  <label className="flex cursor-pointer items-center gap-2 rounded px-1 py-0.5 hover:bg-secondary/50">
                    <Checkbox
                      checked={selected.has(student.id)}
                      onCheckedChange={() => toggle(student.id)}
                    />
                    <span className="text-sm">{student.name}</span>
                    {student.code && (
                      <span className="text-xs text-muted-foreground">
                        {student.code}
                      </span>
                    )}
                  </label>
                </li>
              ))}
            </ul>
            {[...selected].map((studentId) => (
              <input key={studentId} type="hidden" name="memberId" value={studentId} />
            ))}
          </>
        )}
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
        <Button
          type="submit"
          disabled={pending || loading || selectedCount === 0}
          className="w-full sm:w-auto"
        >
          {pending
            ? "Promoting…"
            : `Promote ${selectedCount} student${selectedCount === 1 ? "" : "s"}`}
        </Button>
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
