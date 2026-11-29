"use client";

import { useActionState, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { toast } from "sonner";

import { FormError } from "@/components/shared/form-error";
import { Panel, PanelEmpty, PanelHeader, PanelRowLine } from "@/components/platform/panel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  appointSchoolAdminAction,
  createSchoolAction,
  setSchoolDisabledAction,
} from "@/lib/actions/school-admin-actions";
import type { PlatformSchoolView } from "@/lib/data/platform-types";
import { EMPTY_ACTION_STATE, type ActionState } from "@/lib/types";

/**
 * The schools on the platform.
 *
 * Each school is one row: what it holds, who runs it, and the two actions
 * that change it. Creating a school is a form above the list rather than a
 * page of its own, because it is the one thing an administrator does here
 * often enough to want it to be quick.
 */
export function SchoolsTab({ schools }: { schools: PlatformSchoolView[] }) {
  const [query, setQuery] = useState("");
  const [creating, setCreating] = useState(false);

  const visible = schools.filter((school) =>
    [school.name, school.slug, school.code]
      .filter(Boolean)
      .some((value) =>
        String(value).toLowerCase().includes(query.trim().toLowerCase()),
      ),
  );

  return (
    <div className="space-y-6">
      <Panel>
        <PanelHeader
          title="Add a school"
          description="A school is the boundary for teachers, cohorts and classes."
          actions={
            <Button
              size="sm"
              variant={creating ? "secondary" : "outline"}
              onClick={() => setCreating((open) => !open)}
            >
              <Plus />
              {creating ? "Close" : "New school"}
            </Button>
          }
        />
        {creating ? <CreateSchoolForm onDone={() => setCreating(false)} /> : null}
      </Panel>

      <Panel>
        <PanelHeader
          title={`Schools (${visible.length} of ${schools.length})`}
          description="Appoint an admin, disable a school, or look at what is inside it."
          actions={
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Filter by name or code"
              aria-label="Filter the schools"
              className="w-64"
            />
          }
        />
        {visible.length === 0 ? (
          <PanelEmpty>No school matches that filter.</PanelEmpty>
        ) : (
          <div className="divide-y divide-border">
            {visible.map((school) => (
              <SchoolRow key={school.id} school={school} />
            ))}
          </div>
        )}
      </Panel>
    </div>
  );
}

function CreateSchoolForm({ onDone }: { onDone: () => void }) {
  const router = useRouter();
  const [state, action, pending] = useActionState<ActionState, FormData>(
    async (previous, formData) => {
      const result = await createSchoolAction(previous, formData);
      if (result.success) {
        router.refresh();
        onDone();
      }
      return result;
    },
    EMPTY_ACTION_STATE,
  );

  return (
    <form action={action} className="grid gap-4 px-4 py-4 sm:grid-cols-2">
      <div className="space-y-1.5">
        <Label htmlFor="school-name">School name</Label>
        <Input id="school-name" name="name" required maxLength={120} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="admin-email">Admin email (optional)</Label>
        <Input id="admin-email" name="adminEmail" type="email" />
      </div>
      <div className="sm:col-span-2">
        <FormError message={state.error} />
      </div>
      <Button className="w-fit" disabled={pending}>
        {pending ? "Creating…" : "Create school"}
      </Button>
    </form>
  );
}

function SchoolRow({ school }: { school: PlatformSchoolView }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [email, setEmail] = useState("");

  function run(action: Promise<ActionState>, success: string) {
    startTransition(async () => {
      const result = await action;
      if (result.error) toast.error(result.error);
      else {
        toast.success(success);
        router.refresh();
      }
    });
  }

  return (
    <PanelRowLine className="items-start">
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
          {school.name}
          {school.disabled ? (
            <Badge variant="danger">Disabled</Badge>
          ) : (
            <Badge variant="success">Active</Badge>
          )}
          {school.isLegacy ? <Badge variant="outline">Legacy</Badge> : null}
        </p>
        <p className="mt-1 text-xs text-muted-foreground">
          {school.teacherCount} staff · {school.cohortCount} cohorts ·{" "}
          {school.courseCount} classes · {school.studentCount} students
        </p>
        <p className="mt-1 text-xs text-muted-foreground">
          Admins: {school.admins.join(", ") || "none appointed"}
        </p>
      </div>

      <div className="flex w-full max-w-xl flex-wrap items-center gap-2">
        <Input
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          placeholder="teacher@example.com"
          type="email"
          aria-label={`New admin email for ${school.name}`}
          className="max-w-xs"
        />
        <Button
          variant="outline"
          size="sm"
          disabled={pending || !email}
          onClick={() =>
            run(appointSchoolAdminAction(school.id, email), "Admin appointed")
          }
        >
          Appoint admin
        </Button>
        <Button
          size="sm"
          variant={school.disabled ? "outline" : "destructive"}
          disabled={pending}
          onClick={() =>
            run(
              setSchoolDisabledAction(school.id, !school.disabled),
              school.disabled ? "School enabled" : "School disabled",
            )
          }
        >
          {school.disabled ? "Enable" : "Disable"}
        </Button>
        <code className="border border-border bg-secondary px-1.5 py-0.5 font-mono text-xs">
          {school.code ?? "no code"}
        </code>
      </div>
    </PanelRowLine>
  );
}
