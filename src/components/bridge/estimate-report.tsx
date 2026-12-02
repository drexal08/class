"use client";

import Link from "next/link";
import { ArrowUpRight, FileText, RotateCcw } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { GradeBand } from "@/lib/bridge/grade-bands";
import { cn } from "@/lib/utils";

/** A compact dashboard for the weighted estimate and its report preview. */
export function EstimateReport({
  pct,
  earned,
  maxPoints,
  filled,
  totalSubjects,
  band,
  complete,
  hasGoal,
  onClear,
}: {
  pct: number;
  earned: number;
  maxPoints: number;
  filled: number;
  totalSubjects: number;
  band: GradeBand;
  complete: boolean;
  hasGoal: boolean;
  onClear: () => void;
}) {
  const R = 70;
  const C = 2 * Math.PI * R;
  const dash = (Math.min(100, Math.max(0, pct)) / 100) * C;
  const progress = totalSubjects ? Math.min(100, (filled / totalSubjects) * 100) : 0;
  const bandDot = band.ringClass.includes("warning")
    ? "bg-warning"
    : band.ringClass.includes("danger")
      ? "bg-danger"
      : "bg-primary";

  return (
    <Card className="overflow-hidden p-0">
      <div className="border-b border-border bg-secondary/35 px-5 py-4">
        <p className="micro-label">Your progress</p>
        <h2 className="mt-1 text-lg font-semibold tracking-tight">Estimated report</h2>
      </div>

      <div className="p-5">
        <div className="flex items-center gap-4">
          <div className="relative size-36 shrink-0" aria-label={`${pct.toFixed(1)} percent weighted average`}>
            <svg viewBox="0 0 160 160" className="size-full -rotate-90" aria-hidden="true">
              <circle cx="80" cy="80" r={R} fill="none" stroke="var(--muted)" strokeWidth="10" />
              <circle
                cx="80"
                cy="80"
                r={R}
                fill="none"
                strokeWidth="10"
                strokeLinecap="round"
                strokeDasharray={`${dash} ${C}`}
                className={cn(band.ringClass, "transition-all duration-500 ease-out")}
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-3xl font-semibold tabular-nums tracking-tight">
                {pct.toFixed(1)}<span className="ml-0.5 text-lg text-muted-foreground">%</span>
              </span>
              <span className="mt-0.5 text-[11px] text-muted-foreground">weighted average</span>
            </div>
          </div>

          <div className="min-w-0 flex-1">
            <p className="text-xs font-medium text-muted-foreground">Weighted marks</p>
            <p className="mt-1 text-xl font-semibold tabular-nums">
              {earned.toFixed(0)} <span className="text-sm font-normal text-muted-foreground">/ {maxPoints * 100}</span>
            </p>
            <div className="mt-3 inline-flex items-center gap-2 rounded-md border border-border px-2.5 py-1.5">
              <span className={cn("size-2 rounded-full", bandDot)} />
              <span className="text-sm font-medium">{band.label}</span>
              <span className="text-xs text-muted-foreground">current band</span>
            </div>
          </div>
        </div>

        <div className="mt-5">
          <div className="flex items-center justify-between gap-3 text-xs">
            <span className="font-medium">Subjects entered</span>
            <span className="tabular-nums text-muted-foreground">{filled} of {totalSubjects}</span>
          </div>
          <div
            className="mt-2 h-2 overflow-hidden rounded-full bg-secondary"
            role="progressbar"
            aria-label="Subjects entered"
            aria-valuemin={0}
            aria-valuemax={totalSubjects}
            aria-valuenow={filled}
          >
            <div className="h-full rounded-full bg-primary transition-[width] duration-500" style={{ width: `${progress}%` }} />
          </div>
          <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
            {complete
              ? hasGoal
                ? "Every subject is entered. Keep building toward your goal."
                : band.note
              : "Your estimate updates as you add marks. Fill more subjects for a fuller picture."}
          </p>
        </div>

        <Button asChild className="mt-5 w-full justify-between">
          <Link href="/bridge/report-card">
            <span className="inline-flex items-center gap-2"><FileText className="size-4" aria-hidden /> Peek at my report card</span>
            <ArrowUpRight className="size-4" aria-hidden />
          </Link>
        </Button>

        <Button variant="ghost" onClick={onClear} className="mt-2 w-full text-muted-foreground">
          <RotateCcw className="size-3.5" aria-hidden /> Clear all marks
        </Button>
      </div>
    </Card>
  );
}
