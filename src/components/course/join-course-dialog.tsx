"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { UserPlus } from "lucide-react";

import { FormError } from "@/components/shared/form-error";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { joinCourseAction } from "@/lib/actions/course-actions";
import { EMPTY_ACTION_STATE, type ActionState } from "@/lib/types";

export function JoinCourseDialog({ trigger }: { trigger?: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const [state, formAction, pending] = useActionState<ActionState, FormData>(
    joinCourseAction,
    EMPTY_ACTION_STATE,
  );

  // School codes join a staff team, not a class; steer people to the right form
  // before they submit and get a rejection.
  const looksLikeSchoolCode = code.startsWith("SCH-");

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger ?? (
          <Button variant="outline">
            <UserPlus />
            Join class
          </Button>
        )}
      </DialogTrigger>

      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Join a class</DialogTitle>
          <DialogDescription>
            Enter the class code your teacher shared. It usually starts with
            CL-, ST- or HR-.
          </DialogDescription>
        </DialogHeader>

        <form action={formAction} className="space-y-4">
          <FormError message={state.error} />

          <div className="space-y-2">
            <Label htmlFor="code">Class code</Label>
            <Input
              id="code"
              name="code"
              value={code}
              onChange={(event) => setCode(event.target.value.toUpperCase())}
              required
              maxLength={20}
              autoFocus
              autoCapitalize="characters"
              autoComplete="off"
              spellCheck={false}
              placeholder="CL-ABCDEFGH"
              className="text-center font-mono text-lg tracking-[0.2em] uppercase"
            />
            {looksLikeSchoolCode ? (
              <p className="text-xs text-warning">
                That looks like a school code. School codes add you to a staff
                team — use the{" "}
                <Link href="/join-school" className="underline underline-offset-2">
                  join a school
                </Link>{" "}
                form instead.
              </p>
            ) : (
              <p className="text-xs text-muted-foreground">
                Paste it exactly as your teacher shared it. School codes start
                with SCH-.
              </p>
            )}
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="ghost"
              onClick={() => setOpen(false)}
              disabled={pending}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? "Joining…" : "Join"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
