"use client";

import { useMemo, useState } from "react";

import { Panel, PanelEmpty, PanelHeader } from "@/components/platform/panel";
import { Input } from "@/components/ui/input";
import type { PlatformImportRow } from "@/lib/data/platform-types";

/**
 * Every committed workbook import on the platform.
 *
 * The numbers are the ones recorded at the time of the import, so this is a
 * record of what happened rather than a count of what exists now.
 */
export function ImportHistory({ imports }: { imports: PlatformImportRow[] }) {
  const [query, setQuery] = useState("");

  const rows = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return imports;
    return imports.filter((entry) =>
      [entry.fileName, entry.school, entry.cohort, entry.importedBy]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(needle)),
    );
  }, [imports, query]);

  const totals = useMemo(
    () =>
      rows.reduce(
        (sum, entry) => ({
          rows: sum.rows + entry.rows,
          created: sum.created + entry.created,
          skipped: sum.skipped + entry.skipped,
        }),
        { rows: 0, created: 0, skipped: 0 },
      ),
    [rows],
  );

  return (
    <Panel>
      <PanelHeader
        title="Import history"
        description={`${imports.length} import${imports.length === 1 ? "" : "s"} recorded across every cohort.`}
        actions={
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Filter by file, school or cohort"
            aria-label="Filter the import history"
            className="w-64"
          />
        }
      />
      {rows.length === 0 ? (
        <PanelEmpty>
          {imports.length === 0
            ? "No workbook has been imported yet."
            : "No import matches that filter."}
        </PanelEmpty>
      ) : (
        <>
          <p className="border-b border-border px-4 py-2 text-xs text-muted-foreground">
            {totals.rows} rows read · {totals.created} accounts created ·{" "}
            {totals.skipped} skipped
          </p>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] border-collapse text-sm">
              <thead>
                <tr className="border-b border-border text-left">
                  <th className="px-4 py-2 text-xs font-semibold uppercase tracking-[0.08em] text-muted-foreground">
                    When
                  </th>
                  <th className="px-4 py-2 text-xs font-semibold uppercase tracking-[0.08em] text-muted-foreground">
                    School
                  </th>
                  <th className="px-4 py-2 text-xs font-semibold uppercase tracking-[0.08em] text-muted-foreground">
                    Cohort
                  </th>
                  <th className="px-4 py-2 text-xs font-semibold uppercase tracking-[0.08em] text-muted-foreground">
                    File
                  </th>
                  <th className="px-4 py-2 text-right text-xs font-semibold uppercase tracking-[0.08em] text-muted-foreground">
                    Rows
                  </th>
                  <th className="px-4 py-2 text-right text-xs font-semibold uppercase tracking-[0.08em] text-muted-foreground">
                    New
                  </th>
                  <th className="px-4 py-2 text-right text-xs font-semibold uppercase tracking-[0.08em] text-muted-foreground">
                    Updated
                  </th>
                  <th className="px-4 py-2 text-right text-xs font-semibold uppercase tracking-[0.08em] text-muted-foreground">
                    Skipped
                  </th>
                  <th className="px-4 py-2 text-right text-xs font-semibold uppercase tracking-[0.08em] text-muted-foreground">
                    Errors
                  </th>
                  <th className="px-4 py-2 text-xs font-semibold uppercase tracking-[0.08em] text-muted-foreground">
                    By
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {rows.map((entry) => (
                  <tr key={entry.id} className="align-top">
                    <td className="whitespace-nowrap px-4 py-2 text-xs text-muted-foreground">
                      {formatWhen(entry.createdAt)}
                    </td>
                    <td className="px-4 py-2 text-xs">{entry.school}</td>
                    <td className="px-4 py-2 text-xs">{entry.cohort}</td>
                    <td className="px-4 py-2 text-xs font-mono">{entry.fileName}</td>
                    <td className="px-4 py-2 text-right text-xs tabular-nums">
                      {entry.rows}
                    </td>
                    <td className="px-4 py-2 text-right text-xs tabular-nums text-success">
                      {entry.created}
                    </td>
                    <td className="px-4 py-2 text-right text-xs tabular-nums">
                      {entry.updated}
                    </td>
                    <td className="px-4 py-2 text-right text-xs tabular-nums text-muted-foreground">
                      {entry.skipped}
                    </td>
                    <td className="px-4 py-2 text-right text-xs tabular-nums">
                      {entry.errorCount > 0 ? (
                        <span className="text-danger">{entry.errorCount}</span>
                      ) : (
                        <span className="text-muted-foreground">0</span>
                      )}
                    </td>
                    <td className="px-4 py-2 text-xs text-muted-foreground">
                      {entry.importedBy ?? "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </Panel>
  );
}

function formatWhen(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString();
}
