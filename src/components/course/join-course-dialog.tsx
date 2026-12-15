"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { UserPlus } from "lucide-react";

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

export function JoinCourseDialog({ trigger }: { trigger?: React.ReactNode }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const [navigating, setNavigating] = useState(false);

  // School codes join a staff team, not a class; steer people to the right form
  // before they submit and get a rejection.
  const looksLikeSchoolCode = code.trim().startsWith("SCH-");

  function continueWithCode(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const normalizedCode = code.trim().replace(/\s+/g, "").toUpperCase();
    if (!normalizedCode) return;
    setNavigating(true);
    setOpen(false);
    router.push(`/join/${encodeURIComponent(normalizedCode)}`);
  }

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
            Enter the cohort code from your school to choose a stream and its
            subjects, or a class code from your teacher.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={continueWithCode} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="code">Cohort or class code</Label>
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
              placeholder="CLS-ABCDEFGH"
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
                Cohort codes start with CLS-. School codes start with SCH-.
              </p>
            )}
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="ghost"
              onClick={() => setOpen(false)}
              disabled={navigating}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={navigating || !code.trim()}>
              {navigating ? "Opening…" : "Continue"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
