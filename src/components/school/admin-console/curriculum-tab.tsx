"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Eye, EyeOff, Plus, Save, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Panel, PanelBody, PanelHeader } from "@/components/ui/panel";
import { combinationCodeForStream, LEVELS, subjectsFor } from "@/lib/bridge/combinations";
import { saveStreamCurriculumAction } from "@/lib/actions/school-admin-actions";
import type { CurriculumSubject } from "@/lib/school/report-card";
import { cn } from "@/lib/utils";
import type { Combination } from "./types";

function initialCurriculum(
  combination: Combination,
  saved: CurriculumSubject[] | undefined,
  isCornerstone: boolean,
): CurriculumSubject[] {
  if (saved) return saved;
  if (!isCornerstone) return [];
  const code = combinationCodeForStream(combination.name, "s4");
  const bridge = LEVELS.s4.combos.find((entry) => entry.code === code);
  if (!bridge) return [];
  return subjectsFor("s4", bridge).map((subject) => ({
    name: subject.name,
    kind: bridge.cores.includes(subject.name) ? "CORE" : "SUBSIDIARY",
    credits: subject.weight,
  }));
}

function StreamCurriculum({
  schoolId,
  combination,
  initial,
}: {
  schoolId: string;
  combination: Combination;
  initial: CurriculumSubject[];
}) {
  const router = useRouter();
  const [subjects, setSubjects] = useState(initial);
  const [pending, startTransition] = useTransition();

  function update(index: number, patch: Partial<CurriculumSubject>) {
    setSubjects((current) => current.map((subject, position) => position === index ? { ...subject, ...patch } : subject));
  }

  function add(kind: CurriculumSubject["kind"]) {
    setSubjects((current) => [...current, { name: "", kind, credits: kind === "CORE" ? 7 : 3 }]);
  }

  function save() {
    startTransition(async () => {
      const clean = subjects.map((subject) => ({
        ...subject,
        name: subject.name.trim(),
        credits: Number(subject.credits),
      })).filter((subject) => subject.name);
      const result = await saveStreamCurriculumAction(schoolId, combination.id, clean);
      if (result.error) toast.error(result.error);
      else {
        toast.success(`${combination.name} curriculum saved`);
        router.refresh();
      }
    });
  }

  return (
    <details className="rounded-lg border border-border bg-card" open={false}>
      <summary className="cursor-pointer px-4 py-3 text-sm font-semibold">
        {combination.name}
        <span className="ml-2 font-normal text-muted-foreground">{subjects.length} subjects</span>
      </summary>
      <div className="space-y-4 border-t border-border p-4">
        {(["CORE", "SUBSIDIARY"] as const).map((kind) => (
          <section key={kind} className="space-y-2">
            <h3 className="text-sm font-medium">{kind === "CORE" ? "Core subjects" : "Subsidiaries"}</h3>
            {subjects.map((subject, index) => subject.kind === kind ? (
              <div
                key={`${kind}-${index}`}
                className={cn(
                  "grid gap-2 sm:grid-cols-[minmax(0,1fr)_8rem_auto_auto]",
                  subject.disabled && "opacity-60",
                )}
              >
                <Input
                  aria-label={`${kind} subject name`}
                  value={subject.name}
                  maxLength={120}
                  onChange={(event) => update(index, { name: event.target.value })}
                  placeholder="Subject name"
                />
                <Input
                  aria-label={`${subject.name || kind} credits`}
                  type="number"
                  min={0}
                  max={20}
                  step="0.5"
                  value={subject.credits}
                  onChange={(event) => update(index, { credits: Number(event.target.value) })}
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  aria-pressed={!subject.disabled}
                  title={subject.disabled
                    ? "Hidden from students; its class and grades are kept"
                    : "Visible to students in this stream"}
                  onClick={() => update(index, { disabled: !subject.disabled })}
                >
                  {subject.disabled ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
                  {subject.disabled ? "Disabled" : "Enabled"}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`Remove ${subject.name || "subject"}`}
                  onClick={() => setSubjects((current) => current.filter((_, position) => position !== index))}
                >
                  <Trash2 aria-hidden />
                </Button>
              </div>
            ) : null)}
            <Button type="button" variant="outline" size="sm" onClick={() => add(kind)}>
              <Plus aria-hidden /> Add {kind === "CORE" ? "core subject" : "subsidiary"}
            </Button>
          </section>
        ))}
        <div className="flex justify-end border-t border-border pt-3">
          <Button type="button" disabled={pending} onClick={save}>
            <Save aria-hidden /> Save curriculum
          </Button>
        </div>
      </div>
    </details>
  );
}

export function CurriculumTab({
  schoolId,
  combinations,
  curriculum,
  isCornerstone,
}: {
  schoolId: string;
  combinations: Combination[];
  curriculum: Record<string, CurriculumSubject[]>;
  isCornerstone: boolean;
}) {
  return (
    <Panel>
      <PanelHeader
        title="Subjects by stream"
        description="Set which subjects are core or subsidiary in each stream and the credits report cards use. Bridge defaults are prefilled where a stream is recognized; saving here makes the school's curriculum authoritative. Students only see the subjects enabled here: disabling one hides its class from them while keeping the grades, and removing one archives its class."
      />
      <PanelBody className="space-y-3">
        {combinations.map((combination) => (
          <StreamCurriculum
            key={combination.id}
            schoolId={schoolId}
            combination={combination}
            initial={initialCurriculum(combination, curriculum[combination.id], isCornerstone)}
          />
        ))}
        {combinations.length === 0 && (
          <p className="text-sm text-muted-foreground">Import a cohort to create the school&apos;s streams, then configure their subjects here.</p>
        )}
      </PanelBody>
    </Panel>
  );
}
