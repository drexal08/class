"use client";

import { useMemo, useState } from "react";
import { Printer } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Panel, PanelHeader } from "@/components/ui/panel";
import type { ReportCardSettings } from "@/lib/school/report-card";

import { ReportCardPublishing } from "./report-card-publishing";
import { ReportCardTemplateForm } from "./report-card-template-form";
import type { TermRecord } from "./types";

type Student = { id: string; name: string; code: string | null };
type Cohort = { id: string; label: string };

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
  const [termId, setTermId] = useState(terms[0]?.id ?? "");
  const [studentId, setStudentId] = useState(students[0]?.id ?? "");
  const [cohortId, setCohortId] = useState("");

  const previewUrl = useMemo(() => {
    if (!termId) return "";
    const params = new URLSearchParams({ school: schoolId, term: termId });
    if (studentId) params.set("student", studentId);
    params.set("scale", "0.78");
    return `/admin/report-cards/preview?${params.toString()}`;
  }, [schoolId, termId, studentId]);

  const printUrl = useMemo(() => {
    if (!termId) return "";
    const params = new URLSearchParams({ school: schoolId, term: termId });
    if (cohortId) params.set("cohort", cohortId);
    return `/admin/report-cards/print?${params.toString()}`;
  }, [schoolId, termId, cohortId]);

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
          description="The preview is the sheet as it is printed. At the end of a term, print the whole class in one go."
          actions={
            <Button
              size="sm"
              variant="outline"
              disabled={!printUrl}
              onClick={() => window.open(printUrl, "_blank")}
            >
              <Printer strokeWidth={1.75} />
              Print the class
            </Button>
          }
        />
        <div className="space-y-4 px-4 py-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <Select
              id="report-term"
              label="Term"
              value={termId}
              onChange={setTermId}
              options={terms.map((term) => ({
                value: term.id,
                label: `${term.name} · ${term.academicYear}`,
              }))}
            />
            <Select
              id="report-student"
              label="Student"
              value={studentId}
              onChange={setStudentId}
              options={students.map((student) => ({
                value: student.id,
                label: student.code
                  ? `${student.name} · ${student.code}`
                  : student.name,
              }))}
            />
            <Select
              id="report-cohort"
              label="Class to print"
              value={cohortId}
              onChange={setCohortId}
              options={[
                { value: "", label: "Every class" },
                ...cohorts.map((cohort) => ({
                  value: cohort.id,
                  label: cohort.label,
                })),
              ]}
            />
          </div>

          {previewUrl ? (
            <iframe
              src={previewUrl}
              title="Report card preview"
              className="h-[620px] w-full border border-border bg-white"
            />
          ) : (
            <p className="text-sm text-muted-foreground">
              Create a term first: a report card belongs to a term.
            </p>
          )}
        </div>
      </Panel>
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
