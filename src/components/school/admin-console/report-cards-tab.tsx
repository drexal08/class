"use client";

import { useEffect, useMemo, useState } from "react";
import { Eye, Printer } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Panel, PanelHeader } from "@/components/ui/panel";
import type { ReportCardSettings } from "@/lib/school/report-card";
import {
  reportStreamLabel,
  reportStreamOptions,
  studentsInStream,
} from "@/lib/school/report-streams";

import { ReportCardPublishing } from "./report-card-publishing";
import { ReportCardTemplateForm } from "./report-card-template-form";
import type { TermRecord } from "./types";

type Student = {
  id: string;
  name: string;
  code: string | null;
  combinationId?: string | null;
};
type Cohort = {
  id: string;
  label: string;
  combinations: Array<{ id: string; name: string; shortName: string }>;
};

/**
 * The report card tab of the school console.
 *
 * Three things live here: the template the school prints, the switch that
 * opens the cards to the students, and the preview and bulk printing that
 * turn the marks into paper at the end of a term.
 */
export function ReportCardsTab({
  schoolId,
  settings,
  terms,
  students,
  cohorts,
}: {
  schoolId: string;
  settings: ReportCardSettings;
  terms: TermRecord[];
  students: Student[];
  cohorts: Cohort[];
}) {
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewReady, setPreviewReady] = useState(false);
  const [termId, setTermId] = useState(terms[0]?.id ?? "");
  const [studentId, setStudentId] = useState(students[0]?.id ?? "");
  const [cohortId, setCohortId] = useState("");
  const [streamId, setStreamId] = useState("");
  const selectedTermId = terms.some((term) => term.id === termId)
    ? termId
    : terms[0]?.id ?? "";
  const selectedCohortId = cohorts.some((cohort) => cohort.id === cohortId)
    ? cohortId
    : "";
  const streamOptions = useMemo(
    () => reportStreamOptions(cohorts, selectedCohortId),
    [cohorts, selectedCohortId],
  );
  const selectedStreamId = streamOptions.some(
    (stream) => stream.id === streamId,
  )
    ? streamId
    : "";
  const visibleStudents = useMemo(
    () => studentsInStream(students, selectedStreamId),
    [students, selectedStreamId],
  );
  const selectedStudentId = visibleStudents.some(
    (student) => student.id === studentId,
  )
    ? studentId
    : visibleStudents[0]?.id ?? "";

  useEffect(() => {
    if (!previewOpen) return;
    const frame = requestAnimationFrame(() => setPreviewReady(true));
    return () => cancelAnimationFrame(frame);
  }, [previewOpen]);

  const previewUrl = useMemo(() => {
    if (!selectedTermId || !selectedStudentId) return "";
    const params = new URLSearchParams({ school: schoolId, term: selectedTermId });
    params.set("student", selectedStudentId);
    return `/report-card-preview?${params.toString()}`;
  }, [schoolId, selectedTermId, selectedStudentId]);

  const printUrl = useMemo(() => {
    if (!selectedTermId) return "";
    const params = new URLSearchParams({ school: schoolId, term: selectedTermId });
    if (selectedCohortId) params.set("cohort", selectedCohortId);
    if (selectedStreamId) params.set("stream", selectedStreamId);
    return `/admin/report-cards/print?${params.toString()}`;
  }, [schoolId, selectedTermId, selectedCohortId, selectedStreamId]);

  return (
    <div className="space-y-6">
      <ReportCardTemplateForm schoolId={schoolId} settings={settings} />

      <ReportCardPublishing
        schoolId={schoolId}
        terms={terms}
        cohorts={cohorts}
        published={settings.published}
      />

      <Panel>
        <PanelHeader
          title="Preview and bulk printing"
          description="The preview is the sheet as it is printed. At the end of a term, print a stream, a class or every class in one run."
          actions={
            <Button
              size="sm"
              variant="outline"
              disabled={!printUrl}
              onClick={() => window.open(printUrl, "_blank")}
            >
              <Printer strokeWidth={1.75} />
              {selectedStreamId
                ? "Print the stream"
                : selectedCohortId
                  ? "Print the class"
                  : "Print every class"}
            </Button>
          }
        />
        <div className="space-y-4 px-4 py-4">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Select
              id="report-term"
              label="Term"
              value={selectedTermId}
              onChange={setTermId}
              options={terms.map((term) => ({
                value: term.id,
                label: `${term.name} · ${term.academicYear}`,
              }))}
            />
            <Select
              id="report-student"
              label="Student"
              value={selectedStudentId}
              onChange={setStudentId}
              options={visibleStudents.map((student) => ({
                value: student.id,
                label: student.code
                  ? `${student.name} · ${student.code}`
                  : student.name,
              }))}
            />
            <Select
              id="report-cohort"
              label="Class to print"
              value={selectedCohortId}
              onChange={(value) => {
                setCohortId(value);
                setStreamId("");
              }}
              options={[
                { value: "", label: "Every class" },
                ...cohorts.map((cohort) => ({
                  value: cohort.id,
                  label: cohort.label,
                })),
              ]}
            />
            <Select
              id="report-stream"
              label="Stream to print"
              value={selectedStreamId}
              onChange={setStreamId}
              options={[
                { value: "", label: "Every stream" },
                ...streamOptions.map((stream) => ({
                  value: stream.id,
                  label: reportStreamLabel(stream),
                })),
              ]}
            />
          </div>

          {previewUrl ? (
            <Button variant="outline" onClick={() => setPreviewOpen(true)}>
              <Eye />
              Open full-screen preview
            </Button>
          ) : terms.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Create a term first: a report card belongs to a term.
            </p>
          ) : visibleStudents.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {selectedStreamId
                ? "No students are in this stream."
                : "Add or import students before previewing a report card."}
            </p>
          ) : null}

          {previewUrl ? (
            <div className="overflow-hidden rounded-md border border-border bg-white">
              <iframe
                src={previewUrl}
                title="Report card preview in school console"
                loading="lazy"
                className="h-[620px] w-full border-0 bg-white"
              />
            </div>
          ) : null}
        </div>
      </Panel>

      <Dialog
        open={previewOpen}
        onOpenChange={(open) => {
          setPreviewOpen(open);
          if (!open) setPreviewReady(false);
        }}
      >
        <DialogContent
          className="!inset-0 !left-0 !top-0 !grid-rows-[1fr] !gap-0 !h-dvh !w-screen !max-w-none !translate-x-0 !translate-y-0 !rounded-none !border-0 !p-0 data-[state=open]:animate-none data-[state=closed]:animate-none"
        >
          <DialogTitle className="sr-only">Report card preview</DialogTitle>
          <iframe
            src={previewReady ? previewUrl : "about:blank"}
            title="Report card preview"
            className="h-full min-h-0 w-full border-0 bg-white"
          />
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** One labelled dropdown. */
function Select({
  id,
  label,
  value,
  onChange,
  options,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: Array<{ value: string; label: string }>;
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <select
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="h-9 w-full border border-input bg-background px-3 text-sm"
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  );
}
