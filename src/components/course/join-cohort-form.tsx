"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { ArrowRight } from "lucide-react";

import { FormError } from "@/components/shared/form-error";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { joinCohortAction } from "@/lib/actions/cohort-join-actions";
import { EMPTY_ACTION_STATE, type ActionState } from "@/lib/types";

export type JoinableStream = {
  id: string;
  label: string;
  subjects: string[];
};

export function JoinCohortForm({
  code,
  streams,
  currentStreamId = null,
}: {
  code: string;
  streams: JoinableStream[];
  /** The stream the student is already in, if any. */
  currentStreamId?: string | null;
}) {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(
    joinCohortAction,
    EMPTY_ACTION_STATE,
  );
  // The student is placed in the stream they are already in, so the form
  // opens on it rather than on the first one in the list.
  const [streamCourseId, setStreamCourseId] = useState(
    currentStreamId ?? streams[0]?.id ?? "",
  );
  const selectedStream = streams.find((stream) => stream.id === streamCourseId);
  const alreadyIn = currentStreamId === streamCourseId;

  return (
    <form action={formAction} className="mt-6 space-y-5">
      <input type="hidden" name="code" value={code} />
      <div className="space-y-2">
        <Label htmlFor="cohort-stream">Choose your stream</Label>
        <Select
          name="streamCourseId"
          value={streamCourseId}
          onValueChange={setStreamCourseId}
          required
        >
          <SelectTrigger id="cohort-stream">
            <SelectValue placeholder="Select a stream" />
          </SelectTrigger>
          <SelectContent>
            {streams.map((stream) => (
              <SelectItem key={stream.id} value={stream.id}>
                {stream.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {selectedStream ? (
          <div className="rounded-md border border-border bg-secondary/30 p-3">
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm font-medium">Subjects in {selectedStream.label}</p>
              <Badge variant="outline">
                {selectedStream.subjects.length} subject{selectedStream.subjects.length === 1 ? "" : "s"}
              </Badge>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              {selectedStream.subjects.length > 0
                ? selectedStream.subjects.join(" · ")
                : "No subjects have been assigned to this stream yet."}
            </p>
          </div>
        ) : null}
      </div>

      <FormError message={state.error} />
      <div className="flex flex-wrap items-center gap-2">
        {alreadyIn ? (
          /*
           * The student is already in this stream, so there is nothing to
           * submit. A disabled button is a dead end; the class they are in
           * is where they would go next.
           */
          <Button asChild>
            <Link href={`/course/${streamCourseId}`}>
              Go to {selectedStream?.label ?? "your class"}
              <ArrowRight aria-hidden />
            </Link>
          </Button>
        ) : (
          <Button type="submit" disabled={pending || !streamCourseId}>
            {pending ? "Saving…" : `Join ${selectedStream?.label ?? "stream"}`}
            {!pending && <ArrowRight aria-hidden />}
          </Button>
        )}
        <Button asChild variant="ghost">
          <Link href="/dashboard">Not now</Link>
        </Button>
      </div>
    </form>
  );
}
