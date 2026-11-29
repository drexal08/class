"use client";

import { useActionState, useEffect, useRef } from "react";
import { TriangleAlert } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { EMPTY_ACTION_STATE, type ActionState } from "@/lib/types";

/**
 * A button that destroys something.
 *
 * The interface asks for the exact phrase before the action is sent, and it
 * says plainly what goes with it. Nothing is hidden behind a small print
 * link: the person pressing the button is about to remove real data, so the
 * cost is written next to the button.
 */
export function DangerAction({
  action,
  phrase,
  title,
  description,
  count,
  impact,
  fields,
}: {
  action: (state: ActionState, formData: FormData) => Promise<ActionState>;
  phrase: string;
  title: string;
  description: string;
  count?: number;
  impact?: string;
  fields?: React.ReactNode;
}) {
  const [state, formAction, pending] = useActionState(action, EMPTY_ACTION_STATE);
  const formRef = useRef<HTMLFormElement>(null);

  // A finished deletion clears the phrase, so the next one starts from
  // nothing rather than from the last confirmation.
  useEffect(() => {
    if (state.success) formRef.current?.reset();
  }, [state.success]);

  return (
    <form ref={formRef} action={formAction} className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold">{title}</p>
          <p className="mt-0.5 text-sm text-muted-foreground">{description}</p>
          {impact ? (
            <p className="mt-1 text-xs text-muted-foreground">{impact}</p>
          ) : null}
        </div>
        {typeof count === "number" ? (
          <span className="shrink-0 border border-border px-2 py-0.5 font-mono text-xs tabular-nums text-muted-foreground">
            {count} {count === 1 ? "row" : "rows"}
          </span>
        ) : null}
      </div>

      {fields}

      <div className="flex flex-wrap items-end gap-2">
        <div className="min-w-[16rem] flex-1">
          <Label htmlFor={`confirm-${phrase}`} className="text-xs text-muted-foreground">
            Type <span className="font-mono text-foreground">{phrase}</span> to confirm
          </Label>
          <Input
            id={`confirm-${phrase}`}
            name="confirmation"
            autoComplete="off"
            spellCheck={false}
            placeholder={phrase}
            className="mt-1 font-mono text-xs"
          />
        </div>
        <Button type="submit" variant="destructive" disabled={pending}>
          <TriangleAlert className="size-4" aria-hidden />
          {pending ? "Working…" : "Delete"}
        </Button>
      </div>

      {state.error ? (
        <p role="alert" className="text-sm text-danger">
          {state.error}
        </p>
      ) : null}
      {state.message ? (
        <p className="text-sm text-success">{state.message}</p>
      ) : null}
    </form>
  );
}
