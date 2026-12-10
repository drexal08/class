"use client";

import { memo, useActionState, useCallback, useEffect, useMemo, useState } from "react";
import { Calendar, ChevronDown, ChevronUp, Loader2 } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Panel, PanelEmpty, PanelHeader } from "@/components/ui/panel";
import { promoteCohortAction } from "@/lib/actions/promotion-action";
import { reportStreamLabel } from "@/lib/school/report-streams";
import { EMPTY_ACTION_STATE, type ActionState } from "@/lib/types";

import type { Cohort } from "./types";

/** One student on a cohort's roster. */
type RosterStudent = {
  id: string;
  name: string;
  code: string | null;
  stream: string;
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
}: {
  cohorts: Cohort[];
}) {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(
    promoteCohortAction,
    EMPTY_ACTION_STATE,
  );
  const [expandedCohortId, setExpandedCohortId] = useState<string | null>(null);
  const [openedCohortIds, setOpenedCohortIds] = useState<Set<string>>(() => new Set());

  const sortedCohorts = useMemo(
    () => [...cohorts].sort((a, b) => a.label.localeCompare(b.label)),
    [cohorts],
  );

  function toggleCohort(cohortId: string) {
    setExpandedCohortId((current) => {
      if (current === cohortId) return null;
      setOpenedCohortIds((opened) => new Set(opened).add(cohortId));
      return cohortId;
    });
  }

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
                onClick={() => toggleCohort(cohort.id)}
              >
                <div className="flex items-center gap-3">
                  <Calendar className="size-4 text-muted-foreground" />
                  <div>
                    <p className="text-sm font-medium">{cohort.label}</p>
                    <p className="text-xs text-muted-foreground">
                      {cohort.grade} &bull; {cohort.combinations.map((stream) => reportStreamLabel(stream)).join(", ")} &bull;{" "}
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

              {openedCohortIds.has(cohort.id) && (
                <div hidden={expandedCohortId !== cohort.id}>
                <PromotionForm
                  cohort={cohort}
                  action={formAction}
                  pending={pending}
                  onCancel={() => setExpandedCohortId(null)}
                />
                </div>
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

  const toggle = useCallback((studentId: string) => {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(studentId)) next.delete(studentId);
      else next.add(studentId);
      return next;
    });
  }, []);

  const roster = useMemo(() => students ?? [], [students]);
  const selectedCount = useMemo(
    () => roster.reduce((count, student) => count + Number(selected.has(student.id)), 0),
    [roster, selected],
  );
  const selectAll = useCallback(() => setSelected(new Set(roster.map((student) => student.id))), [roster]);
  const clearSelection = useCallback(() => setSelected(new Set()), []);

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
        <p className="text-xs text-muted-foreground">
          Students keep their current stream: {cohort.combinations.map((stream) => reportStreamLabel(stream)).join(", ")}.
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
              onClick={selectAll}
              disabled={loading || roster.length === 0}
            >
              Select all
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={clearSelection}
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
            <RosterPicker
              roster={roster}
              selected={selected}
              selectedCount={selectedCount}
              onToggle={toggle}
            />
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

const RosterPicker = memo(function RosterPicker({
  roster,
  selected,
  selectedCount,
  onToggle,
}: {
  roster: RosterStudent[];
  selected: Set<string>;
  selectedCount: number;
  onToggle: (studentId: string) => void;
}) {
  const groups = new Map<string, RosterStudent[]>();
  for (const student of roster) {
    const group = groups.get(student.stream) ?? [];
    group.push(student);
    groups.set(student.stream, group);
  }

  const toggleGroup = (students: RosterStudent[], checked: boolean) => {
    // Toggle each member through the owner callback so the form remains the
    // single source of truth for selection.
    for (const student of students) {
      if (selected.has(student.id) !== checked) onToggle(student.id);
    }
  };

  return (
    <div className="max-h-72 space-y-2 overflow-y-auto rounded-md border border-border p-2" aria-label={`${selectedCount} students selected`}>
      {[...groups.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([stream, students]) => {
        const selectedInGroup = students.filter((student) => selected.has(student.id)).length;
        return (
          <details key={stream} open className="rounded border border-border">
            <summary className="flex cursor-pointer list-none items-center gap-2 bg-secondary/40 px-2 py-2 text-sm font-medium">
              <Checkbox
                checked={selectedInGroup === 0 ? false : selectedInGroup === students.length ? true : "indeterminate"}
                aria-label={`Select all ${students.length} students in ${stream}`}
                onClick={(event) => event.stopPropagation()}
                onCheckedChange={(checked) => toggleGroup(students, checked === true)}
              />
              <span className="min-w-0 flex-1 truncate">{stream}</span>
              <span className="text-xs font-normal text-muted-foreground">{selectedInGroup}/{students.length}</span>
            </summary>
            <div className="space-y-0.5 p-1">
              {students.map((student) => (
                <label key={student.id} className="flex items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-secondary/50">
                  <Checkbox checked={selected.has(student.id)} onCheckedChange={() => onToggle(student.id)} />
                  <span className="min-w-0 flex-1 truncate">{student.name}</span>
                  {student.code ? <span className="text-xs text-muted-foreground">{student.code}</span> : null}
                </label>
              ))}
            </div>
          </details>
        );
      })}
    </div>
  );
});
