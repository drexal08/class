"use client";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { Separator } from "@/components/ui/separator";

import type { School } from "./types";

/**
 * The school's own settings.
 *
 * Some of these are read-only on purpose: the slug and the school code are
 * permanent, and changing them would break every link and code already handed
 * out.
 */
export function SettingsTab({ school }: { school: School }) {
  return (
    <Panel>
      <PanelHeader
        title="School settings"
        description="Configure school details and policies."
      />
      <div className="space-y-6 px-4 py-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label>School Name</Label>
            <Input defaultValue={school.name} disabled />
            <p className="text-xs text-muted-foreground">Editing coming soon</p>
          </div>
          <div className="space-y-2">
            <Label>Slug</Label>
            <Input defaultValue={school.slug} disabled />
            <p className="text-xs text-muted-foreground">Cannot be changed</p>
          </div>
        </div>

        <Separator />

        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div className="space-y-1">
              <p className="text-sm font-medium">Teacher approval required</p>
              <p className="text-xs text-muted-foreground">
                Teachers must be approved by an admin before accessing the school
              </p>
            </div>
            <Button variant="outline" size="sm">
              {school.requiresApproval ? "Enabled" : "Disabled"}
            </Button>
          </div>

          <div className="flex items-center justify-between">
            <div className="space-y-1">
              <p className="text-sm font-medium">Legacy school</p>
              <p className="text-xs text-muted-foreground">
                Legacy schools contain migrated data from before school tenancy
              </p>
            </div>
            <Badge variant={school.isLegacy ? "secondary" : "outline"}>
              {school.isLegacy ? "Yes" : "No"}
            </Badge>
          </div>

          <div className="flex items-center justify-between">
            <div className="space-y-1">
              <p className="text-sm font-medium">School status</p>
              <p className="text-xs text-muted-foreground">
                Disabled schools block sign-in but preserve data
              </p>
            </div>
            <Badge variant={school.disabledAt ? "danger" : "success"}>
              {school.disabledAt ? "Disabled" : "Active"}
            </Badge>
          </div>
        </div>
      </div>
    </Panel>
  );
}
