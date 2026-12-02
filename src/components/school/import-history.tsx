"use client";

import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { format } from "date-fns";
import { Download, FileSpreadsheet, Loader2, RefreshCw } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

interface ImportHistoryItem {
  id: string;
  fileName: string;
  fileHash: string;
  rows: number;
  created: number;
  updated: number;
  skipped: number;
  warnings: string[];
  errors: string[];
  streamGroups: Array<{ combination: string; students: Array<{ name: string; code: string }> }>;
  passwordPolicy: string;
  createdAt: string;
  importer: {
    displayName: string | null;
    email: string;
  } | null;
}

async function fetchImports(
  cohortId: string,
  signal?: AbortSignal,
): Promise<ImportHistoryItem[]> {
  const res = await fetch(`/api/admin/cohort/${cohortId}/import-history`, { signal });
  if (!res.ok) throw new Error("Failed to load import history");
  return (await res.json()) as ImportHistoryItem[];
}

export function ImportHistory({ cohortId }: { cohortId: string }) {
  const [imports, setImports] = useState<ImportHistoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [pending, startTransition] = useTransition();

  // The list is the point of this panel, so it loads as soon as the cohort is
  // known rather than waiting for a button press.
  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();

    fetchImports(cohortId, controller.signal)
      .then((data) => {
        if (!cancelled) setImports(data);
      })
      .catch((error: unknown) => {
        if (cancelled || controller.signal.aborted) return;
        toast.error(
          error instanceof Error ? error.message : "Failed to load import history",
        );
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [cohortId]);

  async function refresh() {
    setLoading(true);
    try {
      setImports(await fetchImports(cohortId));
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Failed to load import history",
      );
    } finally {
      setLoading(false);
    }
  }

  async function downloadCredentials(importId: string) {
    startTransition(async () => {
      try {
        const res = await fetch(
          `/api/admin/cohort/${cohortId}/import/${importId}/credentials`,
        );
        if (!res.ok) throw new Error("Failed to download credentials");
        const blob = await res.blob();
        const url = window.URL.createObjectURL(blob);
        const anchor = document.createElement("a");
        anchor.href = url;
        anchor.download = `credentials-${importId}.xlsx`;
        anchor.click();
        window.URL.revokeObjectURL(url);
        toast.success("Credentials downloaded");
      } catch (error) {
        toast.error(
          error instanceof Error ? error.message : "Failed to download credentials",
        );
      }
    });
  }

  return (
    <Card>
      <CardHeader className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <CardTitle className="flex items-center gap-2">
            <FileSpreadsheet className="h-5 w-5 text-muted-foreground" aria-hidden />
            Import history
          </CardTitle>
          <CardDescription>
            Past imports for this cohort, with the credentials handout for each one.
          </CardDescription>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => void refresh()}
          disabled={loading}
        >
          {loading ? (
            <Loader2 className="animate-spin" aria-hidden />
          ) : (
            <RefreshCw aria-hidden />
          )}
          Refresh
        </Button>
      </CardHeader>
      <CardContent>
        {loading && imports.length === 0 ? (
          <div className="flex justify-center py-8">
            <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" aria-hidden />
          </div>
        ) : imports.length === 0 ? (
          <p className="py-8 text-center text-muted-foreground">
            No imports yet for this cohort.
          </p>
        ) : (
          <ul className="space-y-3">
            {imports.map((item) => (
              <li key={item.id} className="rounded-lg border border-border p-4">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">{item.fileName}</p>
                    <p className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
                      <Badge variant="outline">{item.rows} rows</Badge>
                      <span>
                        {item.created} created &middot; {item.updated} updated &middot;{" "}
                        {item.skipped} skipped
                      </span>
                      <span>{item.passwordPolicy} password policy</span>
                    </p>
                    {item.streamGroups.length > 0 && (
                      <div className="mt-2 space-y-1">
                        {item.streamGroups.map((group) => (
                          <details key={group.combination} className="rounded border border-border">
                            <summary className="cursor-pointer bg-secondary/40 px-2 py-1.5 text-xs font-medium">
                              {group.combination} <span className="font-normal text-muted-foreground">({group.students.length} students)</span>
                            </summary>
                            <ul className="grid gap-x-4 px-3 py-2 text-xs text-muted-foreground sm:grid-cols-2">
                              {group.students.map((student) => (
                                <li key={student.code} className="truncate">{student.name} <span className="font-mono">({student.code})</span></li>
                              ))}
                            </ul>
                          </details>
                        ))}
                      </div>
                    )}
                    <p className="mt-1 text-xs text-muted-foreground">
                      Imported by{" "}
                      {item.importer
                        ? (item.importer.displayName ?? item.importer.email)
                        : "a removed account"}{" "}
                      on {format(new Date(item.createdAt), "yyyy-MM-dd HH:mm")}
                    </p>
                    {item.warnings.length > 0 && (
                      <p className="mt-1 text-xs text-warning">
                        Warnings: {item.warnings.join("; ")}
                      </p>
                    )}
                    {item.errors?.length > 0 && (
                      <p className="mt-1 text-xs text-danger">
                        Skipped rows: {item.errors.join("; ")}
                      </p>
                    )}
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => downloadCredentials(item.id)}
                    disabled={pending}
                  >
                    <Download aria-hidden />
                    Credentials
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
