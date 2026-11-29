"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";
import { Copy } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Panel, PanelBody, PanelEmpty, PanelHeader, PanelRowLine } from "@/components/ui/panel";
import { rotateCohortCodeAction } from "@/lib/actions/cohort-actions";

import type { Cohort } from "./types";

/**
 * The join codes.
 *
 * The school code is permanent: it is how teachers find this school and it
 * never changes. A cohort code can be rotated, which is the answer to a code
 * that has been handed to somebody who should not have it.
 */
export function CodesTab({
  schoolCode,
  cohorts,
}: {
  schoolCode: string | null;
  cohorts: Cohort[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  async function copy(code: string | null, label: string) {
    if (!code) {
      toast.error(`No ${label} code yet`);
      return;
    }
    try {
      await navigator.clipboard.writeText(code);
      toast.success(`${label} code copied`);
    } catch (error) {
      console.error("[school-console] could not copy the code", error);
      toast.error("Could not copy the code");
    }
  }

  function rotateCohortCode(cohortId: string, label: string) {
    startTransition(async () => {
      const result = await rotateCohortCodeAction(cohortId);
      if (result.error) toast.error(result.error);
      else toast.success(`${label} code rotated`);
      router.refresh();
    });
  }

  return (
    <Panel>
      <PanelHeader
        title="Join codes"
        description="Share the school code with teachers, and the cohort codes with students."
      />
      <PanelBody>
        <PanelRowLine>
          <div className="min-w-0">
            <p className="text-sm font-medium">School join code</p>
            <p className="mt-1 text-xs text-muted-foreground">
              Permanent code teachers use to join this school
            </p>
          </div>
          <div className="flex items-center gap-2">
            <code className="border border-border bg-secondary px-1.5 py-0.5 font-mono text-xs">
              {schoolCode ?? "—"}
            </code>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void copy(schoolCode, "School")}
            >
              <Copy className="mr-2 size-4" aria-hidden />
              Copy
            </Button>
          </div>
        </PanelRowLine>

        {cohorts.map((cohort: Cohort) => (
          <PanelRowLine key={cohort.id}>
            <div className="min-w-0">
              <p className="text-sm font-medium">{cohort.label}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                {cohort._count.members} students
              </p>
            </div>
            <div className="flex items-center gap-2">
              <code className="border border-border bg-secondary px-1.5 py-0.5 font-mono text-xs">
                {cohort.joinCodes[0]?.code ?? "—"}
              </code>
              <Button
                variant="outline"
                size="sm"
                disabled={pending}
                onClick={() => rotateCohortCode(cohort.id, cohort.label)}
              >
                Rotate
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => void copy(cohort.joinCodes[0]?.code ?? null, cohort.label)}
              >
                <Copy className="mr-2 size-4" aria-hidden />
                Copy
              </Button>
            </div>
          </PanelRowLine>
        ))}
        {cohorts.length === 0 && <PanelEmpty>No cohorts yet</PanelEmpty>}
      </PanelBody>
    </Panel>
  );
}
