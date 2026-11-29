"use client";

import { Panel, PanelHeader, PanelRowLine } from "@/components/platform/panel";

/**
 * The platform's configuration.
 *
 * These values come from the deployment's environment, so they are shown
 * rather than edited: changing one here would change nothing, and pretending
 * otherwise would be worse than saying so.
 */
const SETTINGS: Array<{ label: string; variable: string; note: string }> = [
  {
    label: "Student email domain",
    variable: "NEXT_PUBLIC_STUDENT_EMAIL_DOMAIN",
    note: "The domain a student number signs in against. Changing it after an import changes every student's sign-in address.",
  },
  {
    label: "Firebase project",
    variable: "NEXT_PUBLIC_FIREBASE_PROJECT_ID",
    note: "The project that holds the sign-in accounts.",
  },
  {
    label: "Pusher cluster",
    variable: "NEXT_PUBLIC_PUSHER_CLUSTER",
    note: "The cluster that carries live class and attendance updates.",
  },
  {
    label: "Storage endpoint",
    variable: "AWS_ENDPOINT_URL_S3",
    note: "Where uploaded work is stored.",
  },
  {
    label: "Superuser accounts",
    variable: "SUPERUSER_EMAILS",
    note: "The addresses that may open this console. Your own account is never deleted from here.",
  },
];

export function SettingsTab() {
  return (
    <Panel>
      <PanelHeader
        title="Platform configuration"
        description="Set in the deployment's environment, not here. A change to one of these needs a new deployment to take effect."
      />
      <div className="divide-y divide-border">
        {SETTINGS.map((setting) => (
          <PanelRowLine key={setting.variable} className="items-start">
            <div className="min-w-0">
              <p className="text-sm font-medium">{setting.label}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                {setting.note}
              </p>
            </div>
            <code className="shrink-0 border border-border bg-secondary px-1.5 py-0.5 font-mono text-xs">
              {setting.variable}
            </code>
          </PanelRowLine>
        ))}
      </div>
    </Panel>
  );
}
