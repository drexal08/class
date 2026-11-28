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
  };
};

type CommitResult = {
  created: number;
  updated: number;
  skipped: number;
  errors: string[];
};

type Step = "upload" | "preview" | "done";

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
      setStep("preview");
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
            ? "Upload the class workbook. The sheet matching this cohort is imported; other sheets are ignored."
            : "Upload a workbook with one sheet per cohort. Every sheet is imported and its cohort is created or updated."}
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
              <div
                role="button"
                tabIndex={disabled ? -1 : 0}
                aria-disabled={disabled}
                aria-label="Choose an .xlsx workbook or drop one here"
                onClick={() => {
                  if (!disabled) inputRef.current?.click();
                }}
                onKeyDown={(event) => {
                  if (disabled) return;
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    inputRef.current?.click();
                  }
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
                  "flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-border bg-secondary/30 px-6 py-10 text-center transition-colors outline-none",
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
              </div>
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
                Used for every student account created by this import. The password is
                never stored with the preview.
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
              <ul className="divide-y divide-border">
                {preview.preview.sheets.map((sheet) => (
                  <li
                    key={sheet.sheetName}
                    className="flex flex-wrap items-center justify-between gap-2 px-4 py-3"
                  >
                    <div>
                      <p className="text-sm font-medium">{sheet.label}</p>
                      <p className="text-xs text-muted-foreground">
                        {sheet.grade} · {sheet.combination} · {sheet.academicYear}
                      </p>
                    </div>
                    <p className="text-sm text-muted-foreground">
                      {sheet.rows} student{sheet.rows === 1 ? "" : "s"}
                    </p>
                  </li>
                ))}
              </ul>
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
          <div className="space-y-5" role="status" aria-live="polite">
            <div className="flex items-start gap-3 rounded-lg border border-success/20 bg-success-muted px-4 py-3 text-success">
              <CheckCircle2 className="mt-0.5 size-5 shrink-0" aria-hidden />
              <div>
                <p className="font-medium">Import finished</p>
                <p className="mt-0.5 text-sm">
                  {result.created} created · {result.updated} updated ·{" "}
                  {result.skipped} skipped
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
          </div>
        )}
      </CardContent>
    </Card>
  );
}
