"use client";

import { useMemo, useState } from "react";

import { Panel, PanelEmpty, PanelHeader } from "@/components/platform/panel";
import { Input } from "@/components/ui/input";
import type { PlatformAuditRow } from "@/lib/data/platform-types";

/**
 * The platform audit trail.
 *
 * The rows come from the server, so the log cannot be empty because a
 * request failed; the filter is a plain text match over what is already
 * loaded.
 */
export function AuditLogViewer({ events }: { events: PlatformAuditRow[] }) {
  const [query, setQuery] = useState("");

  const rows = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return events;
    return events.filter((event) =>
      [event.action, event.targetType, event.targetId, event.actor, event.school]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(needle)),
    );
  }, [events, query]);

  return (
    <Panel>
      <PanelHeader
        title="Audit log"
        description={`${events.length} recorded event${events.length === 1 ? "" : "s"}, newest first.`}
        actions={
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Filter by action, person or target"
            aria-label="Filter the audit log"
            className="w-64"
          />
        }
      />
      {rows.length === 0 ? (
        <PanelEmpty>
          {events.length === 0
            ? "Nothing has been recorded yet."
            : "No event matches that filter."}
        </PanelEmpty>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] border-collapse text-sm">
            <thead>
              <tr className="border-b border-border text-left">
                <th className="px-4 py-2 text-xs font-semibold uppercase tracking-[0.08em] text-muted-foreground">
                  When
                </th>
                <th className="px-4 py-2 text-xs font-semibold uppercase tracking-[0.08em] text-muted-foreground">
                  Action
                </th>
                <th className="px-4 py-2 text-xs font-semibold uppercase tracking-[0.08em] text-muted-foreground">
                  Target
                </th>
                <th className="px-4 py-2 text-xs font-semibold uppercase tracking-[0.08em] text-muted-foreground">
                  Who
                </th>
                <th className="px-4 py-2 text-xs font-semibold uppercase tracking-[0.08em] text-muted-foreground">
                  School
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rows.map((event) => (
                <tr key={event.id} className="align-top">
                  <td className="whitespace-nowrap px-4 py-2 text-xs text-muted-foreground">
                    {formatWhen(event.createdAt)}
                  </td>
                  <td className="px-4 py-2 font-mono text-xs">{event.action}</td>
                  <td className="px-4 py-2 text-xs text-muted-foreground">
                    {event.targetType}
                    {event.targetId ? (
                      <span className="ml-1 font-mono">{event.targetId}</span>
                    ) : null}
                  </td>
                  <td className="px-4 py-2 text-xs">{event.actor ?? "—"}</td>
                  <td className="px-4 py-2 text-xs text-muted-foreground">
                    {event.school ?? "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}

function formatWhen(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString();
}
