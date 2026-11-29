"use client";

import { useState } from "react";
import { Server } from "lucide-react";

import { Panel, PanelHeader } from "@/components/platform/panel";
import { Button } from "@/components/ui/button";

/**
 * The migration rehearsal.
 *
 * The run writes to a throwaway school and course and deletes them again, so
 * it proves the schema is sound without touching real records. The output is
 * plain text from a stream, kept in a bordered well: the padding belongs to
 * the well, not to the panel, so the text never sits flush against the rule.
 */
export function MigrationRehearsal() {
  const [pending, setPending] = useState(false);
  const [output, setOutput] = useState<string[]>([]);

  async function runRehearsal() {
    setPending(true);
    setOutput(["Starting migration rehearsal..."]);
    try {
      const response = await fetch("/api/platform/migration/rehearse", {
        method: "POST",
      });
      if (!response.ok || !response.body) {
        throw new Error(`The rehearsal could not start (${response.status})`);
      }
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      while (reader) {
        const { done, value } = await reader.read();
        if (done) break;
        const chunk = decoder.decode(value, { stream: true });
        setOutput((previous) => [
          ...previous,
          ...chunk.split("\n").filter((line) => line.length > 0),
        ]);
      }
    } catch (error) {
      setOutput((previous) => [
        ...previous,
        `Error: ${error instanceof Error ? error.message : String(error)}`,
      ]);
    } finally {
      setPending(false);
    }
  }

  return (
    <Panel>
      <PanelHeader
        title={
          <span className="flex items-center gap-2">
            <Server className="size-4" />
            Migration rehearsal
          </span>
        }
        description="Runs the schema checks against the live database and writes nothing that survives."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={runRehearsal} disabled={pending}>
              {pending ? "Running…" : "Run rehearsal"}
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setOutput([])}
              disabled={pending || output.length === 0}
            >
              Clear output
            </Button>
          </div>
        }
      />
      <div className="p-4">
        <pre className="max-h-96 overflow-auto border border-border bg-muted/40 p-4 font-mono text-xs leading-relaxed text-foreground">
          {output.length === 0
            ? "Run the rehearsal to see the schema checks."
            : output.join("\n")}
        </pre>
      </div>
    </Panel>
  );
}
