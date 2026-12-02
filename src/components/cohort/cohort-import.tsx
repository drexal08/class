"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  FileSpreadsheet,
  Loader2,
  UploadCloud,
  X,
} from "lucide-react";

import { FormError } from "@/components/shared/form-error";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { ImportReadiness } from "@/lib/sdms/import-target";
import { cn } from "@/lib/utils";

const MAX_FILE_BYTES = 8 * 1024 * 1024;

type PreviewSheet = {
  sheetName: string;
  label: string;
  rows: number;
  grade: string;
  combination: string;
  academicYear: string;
  students: Array<{ code: string; name: string; combination: string }>;
};

type PreviewDiff = {
  sheetName: string;
  cohortLabel: string;
  stream: string;
  cohortId: string | null;
  creates: number;
  updates: number;
  absentees: number;
  leftTheClass: number;
  conflicts: string[];
};

type PreviewResponse = {
  token: string;
  commitKey: string;
  expiresAt: string;
  preview: {
    cohortLabel: string | null;
    totalRows: number;
    sheets: PreviewSheet[];
    warnings: Array<{ sheetName: string; message: string }>;
    diffs: PreviewDiff[];
  };
};

type CommitResult = {
  created: number;
  updated: number;
  skipped: number;
  absent: number;
  errors: string[];
};

type Step = "upload" | "preview" | "done";

function groupPreviewSheets(sheets: PreviewSheet[]) {
  const groups = new Map<
    string,
    { key: string; label: string; grade: string; academicYear: string; sheets: PreviewSheet[] }
  >();
  for (const sheet of sheets) {
    const key = sheet.label.trim().toLocaleLowerCase("en") + "\u0000" + sheet.academicYear;
    const group = groups.get(key) ?? {
      key,
      label: sheet.label,
      grade: sheet.grade,
      academicYear: sheet.academicYear,
      sheets: [],
    };
    group.sheets.push(sheet);
    groups.set(key, group);
  }
  return [...groups.values()];
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function validateFile(file: File): string | null {
  if (!/\.xlsx$/i.test(file.name)) {
    return "Only .xlsx workbooks are supported. Save the file as .xlsx first.";
  }
  if (file.size === 0) return "That file is empty.";
  if (file.size > MAX_FILE_BYTES) return "Workbooks may be at most 8 MB.";
  return null;
}

export function CohortImport({
  schoolId,
  cohortId,
  cohortLabel,
  readiness,
}: {
  schoolId: string;
  cohortId?: string;
  cohortLabel?: string;
  readiness: ImportReadiness;
}) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const [overridePassword, setOverridePassword] = useState("");
  const [completeRosterSheets, setCompleteRosterSheets] = useState<string[]>([]);
  const [assignments, setAssignments] = useState<Record<string, string>>({});
  const [preview, setPreview] = useState<PreviewResponse | null>(null);
  const [result, setResult] = useState<CommitResult | null>(null);
  const [step, setStep] = useState<Step>("upload");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  const disabled = pending || !readiness.canCreateAccounts;

  function chooseFile(candidate: File | null | undefined) {
    if (!candidate) return;
    const problem = validateFile(candidate);
    if (problem) {
      setFile(null);
      setError(problem);
      return;
    }
    setFile(candidate);
    setError("");
  }

  function reset() {
    setFile(null);
    setPreview(null);
    setResult(null);
    setStep("upload");
    setError("");
    setOverridePassword("");
    setCompleteRosterSheets([]);
    setAssignments({});
    if (inputRef.current) inputRef.current.value = "";
  }

  async function handlePreview(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file) {
      setError("Choose an .xlsx workbook first.");
      return;
    }
    setError("");
    setPending(true);

    const formData = new FormData();
    formData.append("file", file);
    formData.append("schoolId", schoolId);
    if (cohortId) formData.append("cohortId", cohortId);
    if (overridePassword) formData.append("overridePassword", overridePassword);

    try {
      const response = await fetch("/api/admin/import/preview", {
        method: "POST",
        body: formData,
      });
      const data = (await response.json().catch(() => null)) as
        | (PreviewResponse & { error?: string })
        | null;

      if (!response.ok || !data?.token) {
        setError(data?.error ?? "The workbook could not be previewed.");
        return;
      }

      setPreview(data);
      setAssignments(
        Object.fromEntries(
          data.preview.sheets.flatMap((sheet) =>
            sheet.students.map((student) => [student.code, sheet.combination]),
          ),
        ),
      );
      setStep("preview");
      setCompleteRosterSheets([]);
    } catch {
      setError("Upload failed. Check your connection and try again.");
    } finally {
      setPending(false);
    }
  }

  async function handleCommit() {
    if (!preview) return;
    setError("");
    setPending(true);

    try {
      const response = await fetch("/api/admin/import/commit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token: preview.token,
          commitKey: preview.commitKey,
          overridePassword: overridePassword || undefined,
          completeRosterSheets,
          assignments: Object.entries(assignments).map(([code, combination]) => ({
            code,
            combination,
          })),
        }),
      });
      const data = (await response.json().catch(() => null)) as
        | (CommitResult & { error?: string })
        | null;

      if (!response.ok || !data) {
        setError(data?.error ?? "The import could not be committed.");
        return;
      }

      setResult({
        created: data.created,
        updated: data.updated,
        skipped: data.skipped,
        absent: data.absent ?? 0,
        errors: data.errors ?? [],
      });
      setStep("done");
      router.refresh();
    } catch {
      setError("The import could not be committed. Check your connection and try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <FileSpreadsheet className="size-5 text-muted-foreground" aria-hidden />
          {cohortLabel ? `Import students into ${cohortLabel}` : "Import students"}
        </CardTitle>
        <CardDescription>
          {cohortLabel
            ? "Upload the class workbook. The sheets matching this cohort are imported, one class per stream; other sheets are ignored."
            : "Upload a workbook with one sheet per class. Every class is imported and its cohort is created or updated, with a class for each stream inside it."}
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-5">
        {readiness.mode === "local" && (
          <div className="flex items-start gap-2 rounded-md border border-warning/20 bg-warning-muted px-3 py-2.5 text-sm text-warning">
            <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
            <span>{readiness.message}</span>
          </div>
        )}
        {readiness.mode === "unavailable" && (
          <div className="flex items-start gap-2 rounded-md border border-danger/20 bg-danger-muted px-3 py-2.5 text-sm text-danger">
            <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
            <span>{readiness.message}</span>
          </div>
        )}

        <FormError message={error} />

        {step === "upload" && (
          <form onSubmit={handlePreview} className="space-y-5">
            <div className="space-y-2">
              <Label htmlFor="import-file">Workbook (.xlsx)</Label>
              <button
                type="button"
                disabled={disabled}
                aria-label="Choose an .xlsx workbook or drop one here"
                onClick={() => {
                  if (!disabled) inputRef.current?.click();
                }}
                onDragOver={(event) => {
                  event.preventDefault();
                  if (!disabled) setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={(event) => {
                  event.preventDefault();
                  setDragging(false);
                  if (disabled) return;
                  chooseFile(event.dataTransfer.files?.[0]);
                }}
                className={cn(
                  "flex w-full cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-border bg-secondary/30 px-6 py-10 text-center transition-colors outline-none",
                  "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
                  dragging && "border-foreground bg-secondary",
                  disabled && "cursor-not-allowed opacity-60",
                )}
              >
                <UploadCloud className="size-8 text-muted-foreground" aria-hidden />
                {file ? (
                  <>
                    <p className="text-sm font-medium">{file.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {formatBytes(file.size)} · click to choose a different file
                    </p>
                  </>
                ) : (
                  <>
                    <p className="text-sm font-medium">
                      Drop the workbook here, or click to browse
                    </p>
                    <p className="text-xs text-muted-foreground">
                      .xlsx only · up to 8 MB · up to 2,000 student rows
                    </p>
                  </>
                )}
              </button>
              <input
                ref={inputRef}
                id="import-file"
                type="file"
                accept=".xlsx"
                className="sr-only"
                onChange={(event) => chooseFile(event.target.files?.[0])}
                disabled={disabled}
              />
              {file && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={(event) => {
                    event.stopPropagation();
                    setFile(null);
                    if (inputRef.current) inputRef.current.value = "";
                  }}
                  disabled={pending}
                >
                  <X aria-hidden />
                  Remove file
                </Button>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="override-password">
                Override cohort password <span className="font-normal text-muted-foreground">(optional)</span>
              </Label>
              <Input
                id="override-password"
                type="password"
                value={overridePassword}
                onChange={(event) => setOverridePassword(event.target.value)}
                placeholder="Leave blank for Cla@<year>"
                autoComplete="new-password"
                disabled={pending}
              />
              <p className="text-xs text-muted-foreground">
                Sets the password for accounts this import creates. It is never
                stored with the preview. Students who already changed their own
                password keep it, and a re-import never resets anyone&apos;s
                password.
              </p>
            </div>

            <Button type="submit" disabled={disabled || !file}>
              {pending && <Loader2 className="animate-spin" aria-hidden />}
              {pending ? "Reading workbook…" : "Preview import"}
            </Button>
          </form>
        )}

        {step === "preview" && preview && (
          <div className="space-y-5">
            <div className="rounded-lg border border-border">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
                <p className="text-sm font-medium">
                  {preview.preview.totalRows} student
                  {preview.preview.totalRows === 1 ? "" : "s"} ready to import
                </p>
                <Badge variant="outline">
                  {preview.preview.sheets.length} sheet
                  {preview.preview.sheets.length === 1 ? "" : "s"}
                </Badge>
              </div>
              <div className="space-y-4 p-4">
                {groupPreviewSheets(preview.preview.sheets).map((group) => {
                  const streams = [...new Set(group.sheets.map((sheet) => sheet.combination))];
                  const students = group.sheets.flatMap((sheet) => sheet.students);
                  return (
                    <section
                      key={group.key}
                      className="overflow-hidden rounded-md border border-border"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-secondary/40 px-3 py-2">
                        <div>
                          <p className="text-sm font-semibold">
                            Class {group.label}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            Grade {group.grade} · {group.academicYear}
                          </p>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {streams.map((stream) => (
                            <Badge key={stream} variant="outline">{stream}</Badge>
                          ))}
                        </div>
                      </div>
                      <p className="px-3 py-2 text-xs text-muted-foreground">
                        Choose the stream class for each student. Their class and
                        academic year stay fixed.
                      </p>
                      <ul className="divide-y divide-border">
                        {students.map((student) => (
                          <li
                            key={student.code}
                            className="flex flex-wrap items-center justify-between gap-3 px-3 py-2"
                          >
                            <div className="min-w-0">
                              <p className="truncate text-sm font-medium">{student.name}</p>
                              <p className="text-xs text-muted-foreground">
                                {student.code} · workbook: {student.combination}
                              </p>
                            </div>
                            <label className="flex items-center gap-2 text-xs text-muted-foreground">
                              Stream class
                              <select
                                aria-label={"Stream class for " + student.name}
                                value={assignments[student.code] ?? student.combination}
                                disabled={pending}
                                onChange={(event) =>
                                  setAssignments((current) => ({
                                    ...current,
                                    [student.code]: event.target.value,
                                  }))
                                }
                                className="h-9 rounded-md border border-input bg-background px-2 text-sm text-foreground"
                              >
                                {streams.map((stream) => (
                                  <option key={stream} value={stream}>{stream}</option>
                                ))}
                              </select>
                            </label>
                          </li>
                        ))}
                      </ul>
                    </section>
                  );
                })}
              </div>
            </div>

            {preview.preview.warnings.length > 0 && (
              <div className="rounded-lg border border-warning/20 bg-warning-muted px-4 py-3 text-sm text-warning">
                <p className="flex items-center gap-2 font-medium">
                  <AlertCircle className="size-4" aria-hidden />
                  {preview.preview.warnings.length} warning
                  {preview.preview.warnings.length === 1 ? "" : "s"}
                </p>
                <ul className="mt-2 space-y-1">
                  {preview.preview.warnings.map((warning, index) => (
                    <li key={`${warning.sheetName}-${index}`} className="text-xs">
                      {warning.sheetName}: {warning.message}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {preview.preview.diffs.length > 0 && (
              <div className="space-y-3">
                <p className="text-sm font-medium">Workbook changes before stream choices</p>
                <p className="text-xs text-muted-foreground">
                  Counts reflect the workbook&apos;s original stream tabs. The student choices
                  above change their stream placement within the same class.
                </p>
                {preview.preview.diffs.map((diff) => (
                  <div
                    key={diff.sheetName}
                    className="rounded-lg border border-border px-4 py-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-medium">
                        {diff.cohortLabel}
                        <span className="ml-2 font-normal text-muted-foreground">
                          {diff.stream}
                        </span>
                      </p>
                      <p className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
                        <span className="text-success">{diff.creates} new</span>
                        <span>{diff.updates} existing</span>
                        {diff.absentees > 0 && (
                          <span className="text-warning">
                            {diff.absentees} missing
                          </span>
                        )}
                      </p>
                    </div>

                    {diff.conflicts.length > 0 && (
                      <div className="mt-3 rounded-md border border-danger/20 bg-danger-muted px-3 py-2 text-xs text-danger">
                        <p className="font-medium">
                          {diff.conflicts.length} row
                          {diff.conflicts.length === 1 ? "" : "s"} will be skipped
                        </p>
                        <ul className="mt-1 space-y-1">
                          {diff.conflicts.map((conflict) => (
                            <li key={conflict}>{conflict}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {diff.absentees > 0 && (
                      <label className="mt-3 flex items-start gap-2 text-xs">
                        <input
                          type="checkbox"
                          className="mt-0.5 size-4"
                          checked={completeRosterSheets.includes(diff.sheetName)}
                          onChange={(event) =>
                            setCompleteRosterSheets((current) =>
                              event.target.checked
                                ? [...current, diff.sheetName]
                                : current.filter((name) => name !== diff.sheetName),
                            )
                          }
                        />
                        <span className="text-muted-foreground">
                          This sheet is the complete roster for {diff.stream} in{" "}
                          {diff.cohortLabel}. Check this only if it lists every
                          current student of the stream — the{" "}
                          {diff.leftTheClass} missing will be marked as having
                          left and lose access to the class.{" "}
                          {diff.absentees - diff.leftTheClass > 0 && (
                            <>
                              The other {diff.absentees - diff.leftTheClass}{" "}
                              {diff.absentees - diff.leftTheClass === 1
                                ? "student is"
                                : "students are"}{" "}
                              on another stream of the same class and will move
                              there.
                            </>
                          )}
                        </span>
                      </label>
                    )}
                  </div>
                ))}
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              <Button type="button" onClick={handleCommit} disabled={pending}>
                {pending && <Loader2 className="animate-spin" aria-hidden />}
                {pending ? "Importing…" : "Commit import"}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setStep("upload");
                  setPreview(null);
                }}
                disabled={pending}
              >
                <ArrowLeft aria-hidden />
                Back
              </Button>
            </div>
          </div>
        )}

        {step === "done" && result && (
          <output className="block space-y-5">
            <div className="flex items-start gap-3 rounded-lg border border-success/20 bg-success-muted px-4 py-3 text-success">
              <CheckCircle2 className="mt-0.5 size-5 shrink-0" aria-hidden />
              <div>
                <p className="font-medium">Import finished</p>
                <p className="mt-0.5 text-sm">
                  {result.created} created · {result.updated} updated ·{" "}
                  {result.skipped} skipped
                  {result.absent > 0 && ` · ${result.absent} marked as left`}
                </p>
              </div>
            </div>

            {result.errors.length > 0 && (
              <div className="rounded-lg border border-warning/20 bg-warning-muted px-4 py-3 text-sm text-warning">
                <p className="font-medium">Rows that need attention</p>
                <ul className="mt-2 space-y-1">
                  {result.errors.slice(0, 10).map((message, index) => (
                    <li key={index} className="text-xs">
                      {message}
                    </li>
                  ))}
                </ul>
                {result.errors.length > 10 && (
                  <p className="mt-2 text-xs">
                    …and {result.errors.length - 10} more.
                  </p>
                )}
              </div>
            )}

            <Button type="button" variant="outline" onClick={reset}>
              Import another workbook
            </Button>
          </output>
        )}
      </CardContent>
    </Card>
  );
}
