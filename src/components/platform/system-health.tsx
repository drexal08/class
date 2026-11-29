"use client";

import { useState } from "react";
import { Activity, CheckCircle2, RefreshCw, XCircle } from "lucide-react";

import { Panel, PanelBody, PanelHeader, PanelRowLine } from "@/components/platform/panel";
import { Button } from "@/components/ui/button";
import type { PlatformHealth } from "@/lib/data/platform-types";

const SERVICES: Array<{
  key: keyof PlatformHealth["services"];
  label: string;
  note: string;
}> = [
  {
    key: "database",
    label: "Database",
    note: "PostgreSQL — the record of every account, mark and lesson",
  },
  {
    key: "auth",
    label: "Sign-in",
    note: "Firebase authentication — the door students come through",
  },
  {
    key: "storage",
    label: "File storage",
    note: "Neon Object Storage — where uploaded work lands",
  },
  {
    key: "realtime",
    label: "Realtime",
    note: "Pusher — live updates in classes and attendance",
  },
];

/**
 * The live health of the platform.
 *
 * The report arrives with the page, so the panel has an answer before it is
 * drawn, and the button asks the health endpoint again for a fresh one. A
 * service that is not configured is reported as missing rather than as
 * broken: the platform still runs without file storage.
 */
export function SystemHealth({ initial }: { initial: PlatformHealth }) {
  const [health, setHealth] = useState<PlatformHealth>(initial);
  const [checkedAt, setCheckedAt] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  async function checkAgain() {
    setChecking(true);
    try {
      const response = await fetch("/api/health", { cache: "no-store" });
      const payload = (await response.json()) as PlatformHealth;
      setHealth(payload);
    } catch {
      setHealth({ ...health, ok: false, reason: "The health check did not answer" });
    } finally {
      setCheckedAt(new Date().toLocaleTimeString());
      setChecking(false);
    }
  }

  return (
    <Panel>
      <PanelHeader
        title="System health"
        description={
          checkedAt
            ? `Checked again at ${checkedAt}`
            : "The report below was read when this page loaded."
        }
        actions={
          <Button
            variant="outline"
            size="sm"
            onClick={checkAgain}
            disabled={checking}
          >
            <RefreshCw className={checking ? "animate-spin" : undefined} />
            Check again
          </Button>
        }
      />
      <PanelBody>
        {SERVICES.map((service) => {
          const up = health.services[service.key];
          return (
            <PanelRowLine key={service.key}>
              <div className="min-w-0">
                <p className="text-sm font-medium">{service.label}</p>
                <p className="text-xs text-muted-foreground">{service.note}</p>
              </div>
              <span className="flex shrink-0 items-center gap-2 text-xs">
                {up ? (
                  <>
                    <CheckCircle2 className="size-4 text-success" />
                    <span className="text-success">Ready</span>
                  </>
                ) : (
                  <>
                    <XCircle className="size-4 text-muted-foreground" />
                    <span className="text-muted-foreground">Not configured</span>
                  </>
                )}
              </span>
            </PanelRowLine>
          );
        })}
        {!health.ok ? (
          <PanelRowLine className="bg-danger-muted">
            <p className="flex items-center gap-2 text-sm text-danger">
              <Activity className="size-4" />
              {health.reason ?? "The platform is not answering correctly."}
            </p>
          </PanelRowLine>
        ) : null}
      </PanelBody>
    </Panel>
  );
}
