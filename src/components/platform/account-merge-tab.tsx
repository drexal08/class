"use client";

import { useActionState, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Merge } from "lucide-react";

import { Panel, PanelEmpty, PanelHeader } from "@/components/ui/panel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { mergeAccountsAction } from "@/lib/actions/merge-account-action";
import type { PlatformUserRow } from "@/lib/data/platform-types";
import { EMPTY_ACTION_STATE, type ActionState } from "@/lib/types";

type DuplicateGroup = {
  key: string;
  reason: string;
  value: string;
  users: PlatformUserRow[];
};

/**
 * Accounts that may be the same person.
 *
 * The three signals are the ones that survive an import: a student code, a
 * display name, and the part of an email address before the @. Two accounts
 * with the same display name are not proof of anything — a school can easily
 * have two "Anonymous" students — so these are offered as candidates and the
 * superuser decides.
 */
export function findDuplicateGroups(users: PlatformUserRow[]): DuplicateGroup[] {
  const groups = new Map<string, DuplicateGroup>();

  const add = (reason: string, value: string, user: PlatformUserRow) => {
    const key = `${reason}:${value.toLowerCase()}`;
    const existing = groups.get(key);
    if (!existing) {
      groups.set(key, { key, reason, value, users: [user] });
      return;
    }
    if (!existing.users.some((member) => member.id === user.id)) {
      existing.users.push(user);
    }
  };

  for (const user of users) {
    if (user.studentCode) add("Student code", user.studentCode, user);
    const name = user.displayName?.trim();
    if (name) add("Name", name, user);
    const localPart = user.email.split("@")[0]?.trim();
    if (localPart) add("Email name", localPart, user);
  }

  return Array.from(groups.values())
    .filter((group) => group.users.length > 1)
    .sort((left, right) => right.users.length - left.users.length);
}

export function AccountMergeTab({ users }: { users: PlatformUserRow[] }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [primaryId, setPrimaryId] = useState<string | null>(null);
  const [duplicateId, setDuplicateId] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState("");
  const [state, formAction, pending] = useActionState<ActionState, FormData>(
    async (previous, formData) => {
      const result = await mergeAccountsAction(previous, formData);
      if (result.success) {
        // The duplicate is archived, so the list the server sends back no
        // longer holds it. Clearing the choice here keeps the panel from
        // waiting on a refresh to notice.
        setPrimaryId(null);
        setDuplicateId(null);
        setConfirmation("");
        router.refresh();
      }
      return result;
    },
    EMPTY_ACTION_STATE,
  );

  const groups = useMemo(() => findDuplicateGroups(users), [users]);

  const visibleUsers = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return users;
    return users.filter((user) =>
      [user.email, user.displayName, user.studentCode, user.role]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(needle)),
    );
  }, [users, query]);

  const primary = users.find((user) => user.id === primaryId) ?? null;
  const duplicate = users.find((user) => user.id === duplicateId) ?? null;

  function choosePrimary(id: string) {
    setPrimaryId(id);
    if (duplicateId === id) setDuplicateId(null);
    setConfirmation("");
  }

  function chooseDuplicate(id: string) {
    setDuplicateId(id);
    if (primaryId === id) setPrimaryId(null);
    setConfirmation("");
  }

  return (
    <div className="space-y-6">
      {state.error ? (
        <p className="border border-danger/30 bg-danger-muted px-4 py-3 text-sm text-danger">
          {state.error}
        </p>
      ) : null}
      {state.message ? (
        <p className="border border-success/30 bg-success-muted px-4 py-3 text-sm text-success">
          {state.message}
        </p>
      ) : null}

      <DuplicateCandidates
        groups={groups}
        primaryId={primaryId}
        duplicateId={duplicateId}
        pending={pending}
        onKeep={choosePrimary}
        onMerge={chooseDuplicate}
      />

      {primary && duplicate ? (
        <MergeConfirmation
          primary={primary}
          duplicate={duplicate}
          confirmation={confirmation}
          onConfirmationChange={setConfirmation}
          action={formAction}
          pending={pending}
          onCancel={() => {
            setPrimaryId(null);
            setDuplicateId(null);
            setConfirmation("");
          }}
        />
      ) : null}

      <AllAccounts
        users={visibleUsers}
        query={query}
        onQueryChange={setQuery}
        primaryId={primaryId}
        duplicateId={duplicateId}
        pending={pending}
        onKeep={choosePrimary}
        onMerge={chooseDuplicate}
      />
    </div>
  );
}

/** The groups of accounts that look like the same person. */
function DuplicateCandidates({
  groups,
  primaryId,
  duplicateId,
  pending,
  onKeep,
  onMerge,
}: {
  groups: DuplicateGroup[];
  primaryId: string | null;
  duplicateId: string | null;
  pending: boolean;
  onKeep: (id: string) => void;
  onMerge: (id: string) => void;
}) {
  return (
    <Panel>
      <PanelHeader
        title="Possible duplicates"
        description={
          groups.length === 0
            ? "No two accounts share a student code, a name or an email name."
            : `${groups.length} group${groups.length === 1 ? "" : "s"} share a student code, a name or an email name. Choose which account to keep and which to fold into it.`
        }
      />
      {groups.length === 0 ? (
        <PanelEmpty>Nothing looks like a duplicate at the moment.</PanelEmpty>
      ) : (
        <div className="divide-y divide-border">
          {groups.map((group) => (
            <div key={group.key} className="px-4 py-4">
              <p className="micro-label flex items-center gap-2">
                <AlertTriangle className="size-4 text-warning" />
                {group.reason}: {group.value} · {group.users.length} accounts
              </p>
              <ul className="mt-3 divide-y divide-border border border-border">
                {group.users.map((user) => (
                  <li
                    key={user.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-3 py-2"
                  >
                    <AccountSummary user={user} />
                    <MergeChoice
                      user={user}
                      primaryId={primaryId}
                      duplicateId={duplicateId}
                      pending={pending}
                      onKeep={() => onKeep(user.id)}
                      onMerge={() => onMerge(user.id)}
                    />
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </Panel>
  );
}

/** The last step: what moves, and the word that commits it. */
function MergeConfirmation({
  primary,
  duplicate,
  confirmation,
  onConfirmationChange,
  action,
  pending,
  onCancel,
}: {
  primary: PlatformUserRow;
  duplicate: PlatformUserRow;
  confirmation: string;
  onConfirmationChange: (value: string) => void;
  action: (formData: FormData) => void;
  pending: boolean;
  onCancel: () => void;
}) {
  return (
    <Panel className="border-destructive/40">
      <PanelHeader
        title={
          <span className="flex items-center gap-2 text-destructive">
            <Merge className="size-4" />
            Confirm the merge
          </span>
        }
        description={`${duplicate.displayName || duplicate.email} is archived and everything attached to it moves to ${primary.displayName || primary.email}.`}
      />
      <div className="px-4 py-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="border border-border p-3">
            <p className="micro-label">Kept</p>
            <p className="mt-1 text-sm font-medium">
              {primary.displayName || primary.email}
            </p>
            <p className="text-xs text-muted-foreground">{primary.email}</p>
          </div>
          <div className="border border-border p-3">
            <p className="micro-label">Archived</p>
            <p className="mt-1 text-sm font-medium">
              {duplicate.displayName || duplicate.email}
            </p>
            <p className="text-xs text-muted-foreground">{duplicate.email}</p>
          </div>
        </div>

        <dl className="mt-4 grid grid-cols-2 divide-x divide-y divide-border border border-border sm:grid-cols-4">
          <MoveStat label="Classes" value={duplicate.ownedCourses} />
          <MoveStat label="Enrolments" value={duplicate.enrollments} />
          <MoveStat label="Submissions" value={duplicate.submissions} />
          <MoveStat label="Attendance" value={duplicate.attendanceRecords} />
          <MoveStat label="Grades" value={duplicate.gradeScores} />
          <MoveStat label="Schools" value={duplicate.schools.length} />
          <MoveStat label="Cohorts" value={duplicate.cohorts.length} />
          <MoveStat label="Identities" value={duplicate.identities.length} />
        </dl>

        <form action={action} className="mt-4 space-y-3">
          <input type="hidden" name="primaryUserId" value={primary.id} />
          <input type="hidden" name="duplicateUserId" value={duplicate.id} />
          <div className="max-w-xs space-y-1.5">
            <Label htmlFor="merge-confirmation">Type MERGE to confirm</Label>
            <Input
              id="merge-confirmation"
              name="confirmation"
              value={confirmation}
              onChange={(event) => onConfirmationChange(event.target.value)}
              placeholder="MERGE"
              maxLength={5}
              autoComplete="off"
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              type="submit"
              variant="destructive"
              disabled={pending || confirmation !== "MERGE"}
            >
              {pending ? "Merging…" : "Merge the accounts"}
            </Button>
            <Button type="button" variant="outline" onClick={onCancel} disabled={pending}>
              Cancel
            </Button>
          </div>
        </form>
      </div>
    </Panel>
  );
}

/** Every account on the platform, with the same two choices on each row. */
function AllAccounts({
  users,
  query,
  onQueryChange,
  primaryId,
  duplicateId,
  pending,
  onKeep,
  onMerge,
}: {
  users: PlatformUserRow[];
  query: string;
  onQueryChange: (value: string) => void;
  primaryId: string | null;
  duplicateId: string | null;
  pending: boolean;
  onKeep: (id: string) => void;
  onMerge: (id: string) => void;
}) {
  return (
    <Panel>
      <PanelHeader
        title={`All accounts (${users.length})`}
        description="Every account that is not archived. The table scrolls sideways on a narrow screen."
        actions={
          <Input
            value={query}
            onChange={(event) => onQueryChange(event.target.value)}
            placeholder="Filter by name, email or code"
            aria-label="Filter the accounts"
            className="w-64"
          />
        }
      />
      {users.length === 0 ? (
        <PanelEmpty>No account matches that filter.</PanelEmpty>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[980px] border-collapse text-sm">
            <thead>
              <tr className="border-b border-border text-left">
                <th className="px-4 py-2 micro-label">Name</th>
                <th className="px-4 py-2 micro-label">Email</th>
                <th className="px-4 py-2 micro-label">Role</th>
                <th className="px-4 py-2 micro-label">Student code</th>
                <th className="px-4 py-2 micro-label">School</th>
                <th className="px-4 py-2 text-right micro-label">Classes</th>
                <th className="px-4 py-2 text-right micro-label">Enrolments</th>
                <th className="px-4 py-2 micro-label">Choose</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {users.map((user) => (
                <tr
                  key={user.id}
                  className={
                    primaryId === user.id || duplicateId === user.id
                      ? "bg-secondary/50"
                      : undefined
                  }
                >
                  <td className="px-4 py-2 text-sm font-medium">
                    {user.displayName || "—"}
                  </td>
                  <td className="px-4 py-2 text-xs">{user.email}</td>
                  <td className="px-4 py-2 text-xs">
                    {user.role}
                    {user.platformRole !== "USER" ? (
                      <span className="ml-1 text-muted-foreground">
                        {user.platformRole}
                      </span>
                    ) : null}
                  </td>
                  <td className="px-4 py-2 font-mono text-xs">
                    {user.studentCode ?? "—"}
                  </td>
                  <td className="px-4 py-2 text-xs text-muted-foreground">
                    {user.schools.length > 0 ? user.schools.join(", ") : "—"}
                  </td>
                  <td className="px-4 py-2 text-right text-xs tabular-nums">
                    {user.ownedCourses}
                  </td>
                  <td className="px-4 py-2 text-right text-xs tabular-nums">
                    {user.enrollments}
                  </td>
                  <td className="px-4 py-2">
                    <MergeChoice
                      user={user}
                      primaryId={primaryId}
                      duplicateId={duplicateId}
                      pending={pending}
                      onKeep={() => onKeep(user.id)}
                      onMerge={() => onMerge(user.id)}
                    />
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

/**
 * The two choices a row offers: keep this account, or fold it into the other
 * one. Both the candidate groups and the full table use them, so the wording
 * and the state live in one place.
 */
function MergeChoice({
  user,
  primaryId,
  duplicateId,
  pending,
  onKeep,
  onMerge,
}: {
  user: PlatformUserRow;
  primaryId: string | null;
  duplicateId: string | null;
  pending: boolean;
  onKeep: () => void;
  onMerge: () => void;
}) {
  const name = user.displayName || user.email;

  return (
    <div className="flex shrink-0 gap-2">
      <Button
        size="sm"
        variant={primaryId === user.id ? "default" : "outline"}
        onClick={onKeep}
        disabled={pending}
        aria-label={`Keep ${name}`}
      >
        {primaryId === user.id ? "Kept" : "Keep"}
      </Button>
      <Button
        size="sm"
        variant={duplicateId === user.id ? "destructive" : "outline"}
        onClick={onMerge}
        disabled={pending}
        aria-label={`Merge ${name} into the kept account`}
      >
        {duplicateId === user.id ? "Will be merged" : "Merge"}
      </Button>
    </div>
  );
}

function AccountSummary({ user }: { user: PlatformUserRow }) {
  return (
    <div className="min-w-0">
      <p className="truncate text-sm font-medium">
        {user.displayName || user.email}
      </p>
      <p className="truncate text-xs text-muted-foreground">
        {user.email}
        {user.studentCode ? ` · ${user.studentCode}` : ""}
        {user.schools.length > 0 ? ` · ${user.schools.join(", ")}` : ""}
      </p>
    </div>
  );
}

function MoveStat({ label, value }: { label: string; value: number }) {
  return (
    <div className="px-3 py-2">
      <dt className="micro-label">{label}</dt>
      <dd className="mt-0.5 text-lg font-semibold tabular-nums">{value}</dd>
    </div>
  );
}
