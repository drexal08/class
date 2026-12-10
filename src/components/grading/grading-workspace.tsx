"use client";

import {
  useActionState,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
} from "react";
import { useRouter } from "next/navigation";
import { FileText, Send, Undo2 } from "lucide-react";
import { toast } from "sonner";

import { AttachmentList, type AttachmentSummary } from "@/components/shared/attachment-list";
import { FormError } from "@/components/shared/form-error";
import { UserAvatar } from "@/components/shared/user-avatar";
import {
  CommentThread,
  type ThreadComment,
} from "@/components/stream/comment-thread";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Textarea } from "@/components/ui/textarea";
import {
  ensureSubmissionForStudentAction,
  gradeSubmissionAction,
  returnAllAction,
  returnSubmissionAction,
} from "@/lib/actions/submission-actions";
import type { SubmissionState } from "@/generated/prisma/client";
import {
  EMPTY_ACTION_STATE,
  SUBMISSION_LABELS,
  SUBMISSION_TONES,
  type ActionState,
} from "@/lib/types";
import { cn, displayNameOf, formatDateTime } from "@/lib/utils";

type Criterion = {
  id: string;
  title: string;
  description: string | null;
  points: number;
};

type Row = {
  student: {
    id: string;
    displayName: string | null;
    email: string | null;
    avatarUrl: string | null;
  };
  status: SubmissionState;
  submission: {
    id: string;
    grade: number | null;
    feedback: string | null;
    content: string | null;
    submittedAt: Date | null;
    attachments: AttachmentSummary[];
    rubricScores: { criterionId: string; points: number }[];
    comments: ThreadComment[];
  } | null;
};

type RosterFilter = "all" | "toGrade" | "notTurnedIn" | "graded";
type RosterSort = "status" | "name";

// Precedence used when the roster is ordered by status: work still to mark
// first, then finished work last.
const STATUS_ORDER: SubmissionState[] = [
  "ASSIGNED",
  "SUBMITTED",
  "LATE",
  "GRADED",
  "RETURNED",
];

// Reusable marking phrases so feedback does not have to be retyped each time.
const QUICK_PHRASES = [
  "Great work — clear and well organised.",
  "Good effort. Watch the presentation next time.",
  "You have the main idea; check the details.",
  "Please review the worked examples and try again.",
  "Well done on showing your working.",
  "See me if you would like help with this.",
];

/**
 * Split-screen marking (PRD Module D).
 *
 * Left: the roster and the student's actual work. Right: grade, rubric and
 * private feedback. Keeping both on screen is the whole point — the teacher
 * never loses sight of the work while entering a mark.
 */
export function GradingWorkspace({
  courseId,
  assignmentId,
  assignmentTitle,
  maxPoints,
  rubric,
  rows,
  viewerId,
  canManage,
}: {
  courseId: string;
  assignmentId: string;
  assignmentTitle: string;
  maxPoints: number;
  rubric: Criterion[];
  rows: Row[];
  viewerId: string;
  /** False for an administrator inspecting a class they do not teach. */
  canManage: boolean;
}) {
  const [selectedId, setSelectedId] = useState(rows[0]?.student.id ?? null);
  const [filter, setFilter] = useState<RosterFilter>("all");
  const [sort, setSort] = useState<RosterSort>("status");
  const [returning, startReturn] = useTransition();

  // Selection is always resolved against the full roster so the work panel and
  // grade form keep working even when the selected student is filtered out.
  const selected = useMemo(
    () => rows.find((row) => row.student.id === selectedId) ?? rows[0] ?? null,
    [rows, selectedId],
  );

  const visibleRows = useMemo(() => {
    const filtered = rows.filter((row) => {
      switch (filter) {
        case "toGrade":
          return row.status === "SUBMITTED" || row.status === "LATE";
        case "notTurnedIn":
          return row.status === "ASSIGNED";
        case "graded":
          return row.status === "GRADED" || row.status === "RETURNED";
        default:
          return true;
      }
    });

    if (sort === "name") {
      return [...filtered].sort((a, b) =>
        displayNameOf(a.student).localeCompare(displayNameOf(b.student)),
      );
    }
    return [...filtered].sort(
      (a, b) => STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status),
    );
  }, [rows, filter, sort]);

  // j/k move between students without leaving the keyboard, the way a marker
  // working through a stack actually wants to move. Movement follows the
  // visible (filtered) list so the keys match what is on screen.
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)
      ) {
        return;
      }
      if (event.key !== "j" && event.key !== "k") return;

      const index = visibleRows.findIndex(
        (row) => row.student.id === selected?.student.id,
      );
      if (index === -1) return;

      const nextIndex =
        event.key === "j"
          ? Math.min(index + 1, visibleRows.length - 1)
          : Math.max(index - 1, 0);
      setSelectedId(visibleRows[nextIndex].student.id);
    }

    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [visibleRows, selected]);

  // Advance to the next visible student after saving a grade. On the last
  // student there is nowhere to go, but the grade is still saved.
  function advanceToNextStudent() {
    const index = visibleRows.findIndex(
      (row) => row.student.id === selected?.student.id,
    );
    if (index === -1 || index === visibleRows.length - 1) return;
    setSelectedId(visibleRows[index + 1].student.id);
  }

  const gradedCount = rows.filter((row) =>
    ["GRADED", "RETURNED"].includes(row.status),
  ).length;
  const toGradeCount = rows.filter((row) =>
    ["SUBMITTED", "LATE"].includes(row.status),
  ).length;
  const notTurnedInCount = rows.filter((row) => row.status === "ASSIGNED").length;
  const readyToReturn = rows.some((row) => row.status === "GRADED");

  const filterOptions: { key: RosterFilter; label: string; count: number }[] = [
    { key: "all", label: "All", count: rows.length },
    { key: "toGrade", label: "To grade", count: toGradeCount },
    { key: "notTurnedIn", label: "Not turned in", count: notTurnedInCount },
    { key: "graded", label: "Graded", count: gradedCount },
  ];

  return (
    <div className="grid gap-4 lg:grid-cols-[16rem_minmax(0,1fr)_22rem]">
      {/* Roster rail */}
      <Card className="h-fit overflow-hidden lg:sticky lg:top-20">
        <div className="border-b border-border px-4 py-3">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium">Students</span>
            <span className="text-xs text-muted-foreground tabular-nums">
              {gradedCount}/{rows.length}
            </span>
          </div>
          <div className="mt-1 flex items-center justify-between">
            <span className="text-[11px] text-muted-foreground tabular-nums">
              {toGradeCount} to grade
            </span>
            <span className="text-[11px] text-muted-foreground">
              j / k to move
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1 border-b border-border px-3 py-2">
          <div className="flex flex-wrap items-center gap-1">
            {filterOptions.map((option) => (
              <Button
                key={option.key}
                type="button"
                size="sm"
                variant={filter === option.key ? "secondary" : "ghost"}
                onClick={() => setFilter(option.key)}
              >
                <span className="tabular-nums">
                  {option.label} ({option.count})
                </span>
              </Button>
            ))}
          </div>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="ml-auto shrink-0"
            onClick={() =>
              setSort((prev) => (prev === "status" ? "name" : "status"))
            }
          >
            {sort === "status" ? "Sort: status" : "Sort: A–Z"}
          </Button>
        </div>

        {visibleRows.length === 0 ? (
          <p className="px-4 py-6 text-xs text-muted-foreground">
            No students match this filter.
          </p>
        ) : (
          <ul className="max-h-[70vh] overflow-y-auto">
            {visibleRows.map((row) => {
              const active = row.student.id === selected?.student.id;
              return (
                <li key={row.student.id}>
                  <button
                    type="button"
                    onClick={() => setSelectedId(row.student.id)}
                    aria-current={active ? "true" : undefined}
                    className={cn(
                      "flex w-full items-center gap-2.5 border-l-2 px-4 py-2.5 text-left transition-colors",
                      active
                        ? "border-foreground bg-secondary"
                        : "border-transparent hover:bg-secondary/50",
                    )}
                  >
                    <UserAvatar user={row.student} className="size-7 shrink-0" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm">
                        {displayNameOf(row.student)}
                      </span>
                      <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        <span className="min-w-0 truncate">
                          {SUBMISSION_LABELS[row.status]}
                        </span>
                        {row.status === "LATE" && (
                          <Badge variant="warning" className="shrink-0">
                            Late
                          </Badge>
                        )}
                      </span>
                    </span>
                    {row.submission?.grade !== null &&
                      row.submission?.grade !== undefined && (
                        <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                          {row.submission.grade}
                        </span>
                      )}
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        {readyToReturn && canManage && (
          <div className="border-t border-border p-3">
            <Button
              variant="outline"
              size="sm"
              className="w-full"
              disabled={returning}
              onClick={() =>
                startReturn(async () => {
                  const result = await returnAllAction(courseId, assignmentId);
                  if (result.error) toast.error(result.error);
                  else toast.success("Graded work returned to students");
                })
              }
            >
              <Send strokeWidth={1.75} />
              Return all graded
            </Button>
          </div>
        )}
      </Card>

      {/* The student's work */}
      <Card className="min-w-0 p-6">
        {!selected ? (
          <p className="text-sm text-muted-foreground">
            No students are enrolled in this class yet.
          </p>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <UserAvatar user={selected.student} />
                <div>
                  <p className="font-medium">
                    {displayNameOf(selected.student)}
                  </p>
                  {selected.submission?.submittedAt && (
                    <p className="text-xs text-muted-foreground">
                      Turned in {formatDateTime(selected.submission.submittedAt)}
                    </p>
                  )}
                </div>
              </div>

              <Badge
                variant="outline"
                className={cn(SUBMISSION_TONES[selected.status])}
              >
                {SUBMISSION_LABELS[selected.status]}
              </Badge>
            </div>

            <Separator className="my-5" />

            <h3 className="sr-only">Submitted work for {assignmentTitle}</h3>

            {selected.submission?.content ? (
              <div className="rounded-md bg-secondary p-4 text-sm leading-relaxed whitespace-pre-wrap">
                {selected.submission.content}
              </div>
            ) : null}

            {selected.submission && selected.submission.attachments.length > 0 && (
              <div className="mt-4">
                <AttachmentList
                  attachments={selected.submission.attachments}
                  courseId={courseId}
                  viewerId={viewerId}
                  canManage={canManage}
                />
              </div>
            )}

            {!selected.submission?.content &&
              !selected.submission?.attachments.length && (
                <div className="flex flex-col items-center justify-center rounded-md border border-dashed border-border py-16 text-center">
                  <FileText
                    className="size-5 text-muted-foreground"
                    strokeWidth={1.75}
                    aria-hidden
                  />
                  <p className="mt-3 text-sm font-medium">Nothing turned in</p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    This student has not opened the assignment yet.
                  </p>
                </div>
              )}
          </>
        )}
      </Card>

      {/* Grade, rubric, private feedback */}
      <div className="space-y-4 lg:sticky lg:top-20 lg:h-fit">
        {selected && (
          <GradePanel
            key={selected.student.id}
            courseId={courseId}
            assignmentId={assignmentId}
            row={selected}
            maxPoints={maxPoints}
            rubric={rubric}
            viewerId={viewerId}
            canManage={canManage}
            onAdvance={advanceToNextStudent}
          />
        )}
      </div>
    </div>
  );
}

function GradePanel({
  courseId,
  assignmentId,
  row,
  maxPoints,
  rubric,
  viewerId,
  canManage,
  onAdvance,
}: {
  courseId: string;
  assignmentId: string;
  row: Row;
  maxPoints: number;
  rubric: Criterion[];
  viewerId: string;
  canManage: boolean;
  /** Called after a successful save when the "Save & next" button was used. */
  onAdvance?: () => void;
}) {
  const router = useRouter();
  const [state, formAction, pending] = useActionState<ActionState, FormData>(
    gradeSubmissionAction,
    EMPTY_ACTION_STATE,
  );
  const [returning, startReturn] = useTransition();
  const [creating, startCreating] = useTransition();
  const advanceRef = useRef(false);

  const scores = useMemo(() => {
    const map = new Map<string, number>();
    row.submission?.rubricScores.forEach((score) =>
      map.set(score.criterionId, score.points),
    );
    return map;
  }, [row.submission]);

  const [grade, setGrade] = useState(
    row.submission?.grade != null ? String(row.submission.grade) : "",
  );
  const [criterionValues, setCriterionValues] = useState<Record<string, string>>(
    () => {
      const initial: Record<string, string> = {};
      for (const criterion of rubric) {
        const points = scores.get(criterion.id);
        initial[criterion.id] = points != null ? String(points) : "";
      }
      return initial;
    },
  );
  const [feedback, setFeedback] = useState(row.submission?.feedback ?? "");

  // Retyping the grade after marking each criterion is busywork: the total is
  // just the running sum, so keep the field in step with the rubric.
  function handleCriterionChange(criterionId: string, value: string) {
    const next = { ...criterionValues, [criterionId]: value };
    setCriterionValues(next);

    const values = Object.values(next);
    if (values.some((entry) => entry !== "")) {
      const total = values.reduce((sum, entry) => {
        const parsed = Number.parseFloat(entry);
        return sum + (Number.isNaN(parsed) ? 0 : parsed);
      }, 0);
      setGrade(String(total));
    }
  }

  function appendPhrase(phrase: string) {
    setFeedback((prev) => (prev ? `${prev}\n${phrase}` : phrase));
  }

  useEffect(() => {
    if (state.success) {
      toast.success("Grade saved");
      // Refresh so the roster statuses and counts reflect the new grade.
      router.refresh();
      if (advanceRef.current) {
        advanceRef.current = false;
        onAdvance?.();
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  if (!row.submission) {
    return (
      <Card className="p-5">
        <h3 className="text-base font-semibold leading-tight tracking-tight">
          Grade
        </h3>
        <p className="mt-2 text-sm text-muted-foreground">
          This student has not opened the assignment, so there is no work to
          show. You can still record a grade for missing work.
        </p>

        {canManage && (
          <Button
            type="button"
            variant="outline"
            className="mt-4 w-full"
            disabled={creating}
            onClick={() =>
              startCreating(async () => {
                const result = await ensureSubmissionForStudentAction(
                  courseId,
                  assignmentId,
                  row.student.id,
                );
                if (result.error) {
                  toast.error(result.error);
                  return;
                }
                router.refresh();
              })
            }
          >
            {creating ? "Preparing…" : "Record a grade"}
          </Button>
        )}
      </Card>
    );
  }

  const submissionId = row.submission.id;

  return (
    <>
      <Card className="p-5">
        <form action={formAction} className="space-y-4">
          <input type="hidden" name="submissionId" value={submissionId} />

          <FormError message={state.error} />

          <div className="space-y-2">
            <Label htmlFor="grade">Grade</Label>
            <div className="flex items-center gap-2">
              <Input
                id="grade"
                name="grade"
                type="number"
                min={0}
                max={maxPoints}
                step="0.5"
                value={grade}
                onChange={(event) => setGrade(event.target.value)}
                className="w-24 text-center tabular-nums"
              />
              <span className="text-sm text-muted-foreground">
                out of {maxPoints}
              </span>
            </div>
          </div>

          {rubric.length > 0 && (
            <div className="space-y-2">
              <Label>Rubric</Label>
              <ul className="space-y-2">
                {rubric.map((criterion) => (
                  <li
                    key={criterion.id}
                    className="rounded-md border border-border p-3"
                  >
                    <input
                      type="hidden"
                      name="criterionId"
                      value={criterion.id}
                    />
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-medium">{criterion.title}</p>
                        {criterion.description && (
                          <p className="mt-0.5 text-xs text-muted-foreground">
                            {criterion.description}
                          </p>
                        )}
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <Input
                          name="criterionPoints"
                          type="number"
                          min={0}
                          max={criterion.points}
                          step="0.5"
                          value={criterionValues[criterion.id] ?? ""}
                          onChange={(event) =>
                            handleCriterionChange(
                              criterion.id,
                              event.target.value,
                            )
                          }
                          className="h-8 w-16 text-center tabular-nums"
                          aria-label={`Points for ${criterion.title}`}
                        />
                        <span className="text-xs text-muted-foreground tabular-nums">
                          /{criterion.points}
                        </span>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="space-y-2">
            <Label htmlFor="feedback">Feedback</Label>
            <Textarea
              id="feedback"
              name="feedback"
              rows={4}
              maxLength={10000}
              value={feedback}
              onChange={(event) => setFeedback(event.target.value)}
              placeholder="What did they do well, and what should they work on?"
            />
            <div className="space-y-1.5">
              <p className="text-xs text-muted-foreground">Quick phrases</p>
              <div className="flex flex-wrap gap-1.5">
                {QUICK_PHRASES.map((phrase) => (
                  <Button
                    key={phrase}
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => appendPhrase(phrase)}
                  >
                    {phrase}
                  </Button>
                ))}
              </div>
            </div>
          </div>

          {canManage ? (
            <div className="flex gap-2">
              <Button
                type="submit"
                className="flex-1"
                disabled={pending}
                onClick={() => {
                  advanceRef.current = false;
                }}
              >
                {pending ? "Saving…" : "Save grade"}
              </Button>

              <Button
                type="submit"
                variant="outline"
                disabled={pending}
                onClick={() => {
                  advanceRef.current = true;
                }}
              >
                Save &amp; next
              </Button>

              {row.status === "GRADED" && (
                <Button
                  type="button"
                  variant="outline"
                  disabled={returning}
                  onClick={() =>
                    startReturn(async () => {
                      const result = await returnSubmissionAction(submissionId);
                      if (result.error) toast.error(result.error);
                      else toast.success("Returned to student");
                    })
                  }
                >
                  <Send strokeWidth={1.75} />
                  Return
                </Button>
              )}
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">
              Read-only inspection. Only a teacher of this class can change a
              grade.
            </p>
          )}

          {row.status === "RETURNED" && (
            <p className="flex items-start gap-2 text-xs text-muted-foreground">
              <Undo2 className="mt-0.5 size-3.5 shrink-0" aria-hidden />
              Returned — the student can see this grade and feedback.
            </p>
          )}
        </form>
      </Card>

      <Card className="p-5">
        <h3 className="text-base font-semibold leading-tight tracking-tight">
          Private comments
        </h3>
        <p className="mb-3 text-xs text-muted-foreground">
          Only this student can see these.
        </p>
        <CommentThread
          comments={row.submission.comments}
          courseId={courseId}
          submissionId={submissionId}
          viewerId={viewerId}
          canModerate={canManage}
          canComment={canManage}
          placeholder="Add a private comment"
          emptyLabel="No private comments yet."
        />
      </Card>
    </>
  );
}
