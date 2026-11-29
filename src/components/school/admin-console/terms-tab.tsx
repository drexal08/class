"use client";

import { TermManager } from "@/components/admin/term-manager";
import { Panel, PanelHeader } from "@/components/ui/panel";

import type { TermRecord } from "./types";

/**
 * The reporting terms.
 *
 * Grades, attendance and report cards are all recorded against a term, so the
 * terms are set up before any of them are used.
 */
export function TermsTab({
  schoolId,
  terms,
}: {
  schoolId: string;
  terms: TermRecord[];
}) {
  return (
    <Panel>
      <PanelHeader
        title="Reporting terms"
        description="Grades, attendance and report cards are all recorded against a term. Exactly one term is active at a time and it is the default whenever a gradebook or register is opened."
      />
      <div className="px-4 py-4">
        <TermManager terms={terms} schoolId={schoolId} />
      </div>
    </Panel>
  );
}
