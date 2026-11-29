"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Loader2, AlertCircle, UserCheck, UserX } from "lucide-react";
import { resolveDisputeActionSimple } from "@/lib/actions/cohort-actions";
import type { ActionState } from "@/lib/types";

interface DisputeMember {
  studentCode: string | null;
  displayName: string | null;
  nameAsImported: string | null;
}

interface Dispute {
  id: string;
  code: string;
  note: string | null;
  createdAt: string;
  cohortId: string;
  cohortLabel: string;
  member: { id: string; user: DisputeMember };  /** The other active students in the same cohort, for a reassignment. */
  candidates: Array<DisputeMember & { id: string }>;
}

export function DisputeQueue({ disputes }: { disputes: Dispute[] }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function run(action: Promise<ActionState>, success: string) {
    startTransition(async () => {
      const result = await action;
      if (result.error) toast.error(result.error);
      else {
        toast.success(success);
        router.refresh();
      }
    });
  }

  if (disputes.length === 0) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <AlertCircle className="h-5 w-5 text-muted-foreground" />
            Dispute queue
          </CardTitle>
          <CardDescription>No open disputes</CardDescription>
        </CardHeader>
        <CardContent>
          <p className="text-center text-muted-foreground py-8">
            No student has disputed a name on the roster.
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <AlertCircle className="h-5 w-5 text-warning" />
          Dispute queue ({disputes.length})
        </CardTitle>
        <CardDescription>
          Students who disputed their claimed identity. Move the number to the
          student it really belongs to, or release it so the roster can be
          corrected.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="space-y-4">
          {disputes.map((dispute) => (
            <DisputeRow
              key={dispute.id}
              dispute={dispute}
              pending={pending}
              run={run}
            />
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

function DisputeRow({
  dispute,
  pending,
  run,
}: {
  dispute: Dispute;
  pending: boolean;
  run: (action: Promise<ActionState>, success: string) => void;
}) {
  const [target, setTarget] = useState("");
  const name =
    dispute.member.user.displayName ??
    dispute.member.user.nameAsImported ??
    "Unknown";

  return (
    <div className="rounded-lg border border-border p-4">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex-1 min-w-0">
          <p className="font-medium">{name}</p>
          <p className="text-sm text-muted-foreground">
            Number: <code className="font-mono">{dispute.code}</code> ·{" "}
            {dispute.cohortLabel}
          </p>
          {dispute.note && (
            <p className="text-sm mt-1 text-muted-foreground">Note: {dispute.note}</p>
          )}
          <p className="text-xs text-muted-foreground mt-1">
            Filed: {new Date(dispute.createdAt).toLocaleString()}
          </p>
        </div>
        <Badge variant="warning">Disputed</Badge>
      </div>

      <div className="mt-4 flex flex-wrap items-end gap-2">
        <div className="min-w-48 space-y-1">
          <Select value={target} onValueChange={setTarget} disabled={pending}>
            <SelectTrigger aria-label="Student the number belongs to">
              <SelectValue placeholder="The number belongs to…" />
            </SelectTrigger>
            <SelectContent>
              {dispute.candidates.map((candidate) => (
                <SelectItem key={candidate.id} value={candidate.id}>
                  {candidate.displayName ?? candidate.nameAsImported ?? "Unknown"}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <Button
          variant="outline"
          disabled={pending || !target}
          onClick={() =>
            run(
              resolveDisputeActionSimple(
                dispute.cohortId,
                dispute.id,
                "REASSIGN",
                target,
              ),
              "The numbers were exchanged",
            )
          }
        >
          {pending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <UserCheck className="mr-2 h-4 w-4" />}
          Move number
        </Button>

        <Button
          variant="destructive"
          disabled={pending}
          onClick={() =>
            run(
              resolveDisputeActionSimple(
                dispute.cohortId,
                dispute.id,
                "UNASSIGN",
              ),
              "Number released, the roster can be corrected",
            )
          }
        >
          <UserX className="mr-2 h-4 w-4" /> Release number
        </Button>
      </div>

      <p className="mt-3 text-xs text-muted-foreground">
        Moving the number exchanges it with the number of the student you pick:
        the names stay with the people, the numbers swap places. Both students
        are asked to confirm their identity again.
      </p>
    </div>
  );
}
