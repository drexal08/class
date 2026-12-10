"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { deleteCohortAction } from "@/lib/actions/cohort-delete-action";
import { COHORT_DELETION_PHRASE } from "@/lib/sdms/deletion-phrases";
import { EMPTY_ACTION_STATE } from "@/lib/types";

/**
 * The delete control on a cohort.
 *
 * The button starts closed and opens into a short form, so a roster full of
 * cohorts does not turn into a wall of confirmation boxes. The phrase is the
 * cohort's own: one cohort, one deliberate word.
 */
export function CohortDeleteButton({
  cohortId,
  cohortLabel,
}: {
  cohortId: string;
  cohortLabel: string;
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState(
    deleteCohortAction,
    EMPTY_ACTION_STATE,
  );
  const formRef = useRef<HTMLFormElement>(null);

  // A finished deletion clears the phrase. The cohort itself disappears from
  // the list when the page refreshes, so there is nothing else to close.
  useEffect(() => {
    if (state.success) formRef.current?.reset();
  }, [state.success]);

  if (!open) {
    return (
      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={() => setOpen(true)}
        className="text-danger hover:bg-danger-muted"
      >
        <Trash2 className="size-4" aria-hidden />
        Delete
      </Button>
    );
  }

  return (
    <form ref={formRef} action={formAction} className="w-full space-y-2">
      <input type="hidden" name="cohortId" value={cohortId} />
      <p className="text-sm text-muted-foreground">
        Delete <span className="font-medium text-foreground">{cohortLabel}</span>,
        its members and its classes. Student accounts that belong only to this
        class are deleted from Firebase too; a member still active elsewhere
        keeps their account. This cannot be undone.
      </p>
      <div className="flex flex-wrap items-end gap-2">
        <div className="min-w-[14rem] flex-1">
          <Label
            htmlFor={`confirm-cohort-${cohortId}`}
            className="text-xs text-muted-foreground"
          >
            Type <span className="font-mono text-foreground">{COHORT_DELETION_PHRASE}</span>{" "}
            to confirm
          </Label>
          <Input
            id={`confirm-cohort-${cohortId}`}
            name="confirmation"
            autoComplete="off"
            spellCheck={false}
            placeholder={COHORT_DELETION_PHRASE}
            className="mt-1 font-mono text-xs"
          />
        </div>
        <Button type="submit" variant="destructive" size="sm" disabled={pending}>
          {pending ? "Deleting…" : "Delete cohort"}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => setOpen(false)}
        >
          Cancel
        </Button>
      </div>
      {state.error ? (
        <p role="alert" className="text-sm text-danger">
          {state.error}
        </p>
      ) : null}
    </form>
  );
}
