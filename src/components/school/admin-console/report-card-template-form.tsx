"use client";

import { useActionState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { saveReportCardSettingsAction } from "@/lib/actions/report-card-actions";
import type { ReportCardSettings } from "@/lib/school/report-card";
import { EMPTY_ACTION_STATE, type ActionState } from "@/lib/types";

import {
  ReportCardGradingScaleEditor,
  ReportCardImageField,
} from "./report-card-fields";

/**
 * The template of the printed report card.
 *
 * Everything the sheet shows is editable here: the school's contact block,
 * the two crests and the stamp, the grading scale and the notes under the
 * table. The switch that opens the cards to students lives elsewhere — it is
 * a different decision from how the sheet looks.
 */
export function ReportCardTemplateForm({
  schoolId,
  settings,
}: {
  schoolId: string;
  settings: ReportCardSettings;
}) {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(
    saveReportCardSettingsAction,
    EMPTY_ACTION_STATE,
  );

  return (
    <Panel>
      <PanelHeader
        title="Report card template"
        description="Everything printed on the report card: the school details, the two crests, the grading scale and the notes under the table."
      />
      <form action={formAction} className="space-y-6 px-4 py-4">
        <input type="hidden" name="schoolId" value={schoolId} />

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="School name" name="schoolName" defaultValue={settings.schoolName} />
          <Field label="P.O. Box" name="poBox" defaultValue={settings.poBox} />
          <Field label="Telephone" name="phone" defaultValue={settings.phone} />
          <Field label="Website" name="website" defaultValue={settings.website} />
          <Field label="Email" name="email" type="email" defaultValue={settings.email} />
          <Field label="Title" name="title" defaultValue={settings.title} />
          <Field
            label="Next term label"
            name="nextTermLabel"
            defaultValue={settings.nextTermLabel}
            placeholder="Term 2"
          />
          <Field
            label="Next term starts on"
            name="nextTermStartsOn"
            type="date"
            defaultValue={settings.nextTermStartsOn ?? ""}
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <ReportCardImageField
            schoolId={schoolId}
            kind="crest"
            label="Crest (left)"
            name="crestKey"
            defaultValue={settings.crestKey ?? ""}
            defaultUrl={settings.crestUrl ?? ""}
          />
          <ReportCardImageField
            schoolId={schoolId}
            kind="emblem"
            label="Emblem (right)"
            name="emblemKey"
            defaultValue={settings.emblemKey ?? ""}
            defaultUrl={settings.emblemUrl ?? ""}
          />
          <ReportCardImageField
            schoolId={schoolId}
            kind="stamp"
            label="Stamp"
            name="stampKey"
            defaultValue={settings.stampKey ?? ""}
            defaultUrl={settings.stampUrl ?? ""}
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="draftNotice">Reference-copy notice</Label>
          <Input
            id="draftNotice"
            name="draftNotice"
            defaultValue={settings.draftNotice}
          />
          <p className="text-xs text-muted-foreground">
            The line printed at the foot of a CLA Bridge preview, which says the
            sheet is not an official report. The official report card never
            carries it.
          </p>
        </div>

        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            name="showClassAverage"
            value="true"
            defaultChecked={settings.showClassAverage}
          />
          Explain the class average column in the legend
        </label>

        <div className="grid gap-4 sm:grid-cols-3">
          <Field
            label="Name of the note row"
            name="gradingNoteLabel"
            defaultValue={settings.gradingNoteLabel}
          />
          <Field
            label="Note under the left half of the grading scale"
            name="gradingNoteLeft"
            defaultValue={settings.gradingNoteLeft}
          />
          <Field
            label="Note under the right half of the grading scale"
            name="gradingNoteRight"
            defaultValue={settings.gradingNoteRight}
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="extraNotes">Notes under the table</Label>
          <textarea
            id="extraNotes"
            name="extraNotes"
            rows={3}
            defaultValue={settings.extraNotes.join("\n")}
            className="w-full border border-input bg-background px-3 py-2 text-sm"
          />
          <p className="text-xs text-muted-foreground">
            One note per line. The legend of the assessment columns is printed
            automatically.
          </p>
        </div>

        <ReportCardGradingScaleEditor bands={settings.gradingScale} />

        <div className="flex items-center gap-3">
          <Button type="submit" disabled={pending}>
            {pending ? "Saving…" : "Save template"}
          </Button>
          {state.error ? (
            <p className="text-sm text-danger" role="alert">
              {state.error}
            </p>
          ) : null}
          {state.success ? (
            <p className="text-sm text-success">Template saved.</p>
          ) : null}
        </div>
      </form>
    </Panel>
  );
}

function Field({
  label,
  name,
  defaultValue,
  type = "text",
  placeholder,
}: {
  label: string;
  name: string;
  defaultValue: string;
  type?: string;
  placeholder?: string;
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={`field-${name}`}>{label}</Label>
      <Input
        id={`field-${name}`}
        name={name}
        type={type}
        defaultValue={defaultValue}
        placeholder={placeholder}
      />
    </div>
  );
}
