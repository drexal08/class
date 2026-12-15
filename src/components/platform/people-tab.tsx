"use client";

import { useMemo, useState } from "react";
import { GraduationCap, UserRound, Users } from "lucide-react";

import { Panel, PanelEmpty, PanelHeader, PanelRowLine } from "@/components/ui/panel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { PlatformUserRow } from "@/lib/data/platform-types";
import {
  cohortsWithHeadcounts,
  type PlacementAccount,
  type PlacementCohort,
} from "@/lib/platform/roster";

/**
 * People and the groups they are in.
 *
 * Accounts and cohorts are different records. An account is a person; a
 * cohort is a year of school holding a set of people. They are shown in
 * separate panels with their own counts, so a cohort's headcount is never
 * mistaken for a number of accounts.
 *
 * The people who are in neither are set aside at the end. They have signed
 * in and found an empty dashboard, and they cannot be fixed until somebody
 * knows who they are.
 */
export function PeopleTab({
  users,
  cohorts,
}: {
  users: PlatformUserRow[];
  cohorts: PlacementCohort[];
}) {
  const [query, setQuery] = useState("");
  const [role, setRole] = useState<"all" | "STUDENT" | "TEACHER">("all");
  const [showUnplaced, setShowUnplaced] = useState(false);

  const accounts = useMemo<PlacementAccount[]>(
    () =>
      users.map((user) => ({
        id: user.id,
        email: user.email,
        displayName: user.displayName,
        role: user.role,
        schools: user.schools,
        cohorts: user.cohorts,
      })),
    [users],
  );

  const cohortRows = useMemo(
    () => cohortsWithHeadcounts(cohorts, accounts),
    [cohorts, accounts],
  );

  const needle = query.trim().toLowerCase();

  const matchingAccounts = useMemo(
    () =>
      accounts.filter((account) => {
        if (role !== "all" && account.role !== role) return false;
        if (!needle) return true;
        return [account.email, account.displayName, ...account.cohorts]
          .filter(Boolean)
          .some((value) => String(value).toLowerCase().includes(needle));
      }),
    [accounts, role, needle],
  );

  const matchingCohorts = useMemo(
    () =>
      cohortRows.filter((cohort) => {
        if (!needle) return true;
        return [cohort.label, cohort.grade, cohort.school]
          .filter(Boolean)
          .some((value) => String(value).toLowerCase().includes(needle));
      }),
    [cohortRows, needle],
  );

  const placementById = useMemo(
    () => new Map(users.map((user) => [user.id, user.placement])),
    [users],
  );

  const unplaced = useMemo(
    () =>
      users.filter(
        (user) => user.placement === "unplaced" && user.role === "STUDENT",
      ),
    [users],
  );

  const matchingUnplaced = useMemo(() => {
    if (!needle) return unplaced;
    return unplaced.filter((user) =>
      [user.email, user.displayName]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(needle)),
    );
  }, [unplaced, needle]);

  const visibleAccounts = showUnplaced
    ? matchingAccounts
    : matchingAccounts.filter(
        (account) => placementById.get(account.id) !== "unplaced",
      );

  return (
    <div className="space-y-6">
      <Panel>
        <PanelHeader
          title={`Cohorts (${matchingCohorts.length} of ${cohortRows.length})`}
          description="A cohort is a group of people in one year of school. The number beside it is how many student accounts are in it."
          actions={
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Filter by name or email"
              aria-label="Filter the people and cohorts"
              className="w-64"
            />
          }
        />
        {matchingCohorts.length === 0 ? (
          <PanelEmpty>No cohort matches that filter.</PanelEmpty>
        ) : (
          <div className="divide-y divide-border">
            {matchingCohorts.map((cohort) => (
              <PanelRowLine key={cohort.id}>
                <div className="min-w-0">
                  <p className="flex items-center gap-2 text-sm font-medium">
                    <GraduationCap
                      className="size-4 shrink-0 text-muted-foreground"
                      aria-hidden
                    />
                    {cohort.label}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {/* A cohort is usually named after its grade. */}
                    {cohort.label === cohort.grade ? null : `${cohort.grade} · `}
                    {cohort.school}
                  </p>
                </div>
                <Badge variant="outline" className="shrink-0">
                  {cohort.headcount}{" "}
                  {cohort.headcount === 1 ? "student" : "students"}
                </Badge>
              </PanelRowLine>
            ))}
          </div>
        )}
      </Panel>

      <Panel>
        <PanelHeader
          title={`Accounts (${visibleAccounts.length} of ${matchingAccounts.length})`}
          description="An account is a person. Teachers are on a school's staff team; students are in a cohort."
          actions={
            <>
              <Select
                value={role}
                onValueChange={(value) =>
                  setRole(value as "all" | "STUDENT" | "TEACHER")
                }
              >
                <SelectTrigger className="w-40" aria-label="Filter by role">
                  <SelectValue placeholder="Every account" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Every account</SelectItem>
                  <SelectItem value="STUDENT">Students</SelectItem>
                  <SelectItem value="TEACHER">Teachers</SelectItem>
                </SelectContent>
              </Select>
              <Button
                variant={showUnplaced ? "secondary" : "outline"}
                size="sm"
                onClick={() => setShowUnplaced((shown) => !shown)}
              >
                {showUnplaced ? "Hide the unplaced" : "Show the unplaced"}
              </Button>
            </>
          }
        />
        {visibleAccounts.length === 0 ? (
          <PanelEmpty>No account matches that filter.</PanelEmpty>
        ) : (
          <div className="divide-y divide-border">
            {visibleAccounts.map((account) => {
              const unplacedRow = placementById.get(account.id) === "unplaced";
              return (
                <PanelRowLine key={account.id}>
                  <div className="min-w-0">
                    <p className="flex items-center gap-2 text-sm font-medium">
                      <UserRound
                        className="size-4 shrink-0 text-muted-foreground"
                        aria-hidden
                      />
                      {account.displayName || "—"}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">
                      {account.email}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    {account.cohorts.length > 0 ? (
                      <span className="text-xs text-muted-foreground">
                        {account.cohorts.join(", ")}
                      </span>
                    ) : null}
                    {account.schools.length > 0 ? (
                      <span className="text-xs text-muted-foreground">
                        {account.schools.join(", ")}
                      </span>
                    ) : null}
                    {unplacedRow ? (
                      <Badge variant="warning">In no cohort</Badge>
                    ) : null}
                    <Badge variant="outline">{account.role}</Badge>
                  </div>
                </PanelRowLine>
              );
            })}
          </div>
        )}
      </Panel>

      {/*
        The people who belong nowhere are set aside rather than mixed in with
        the rest. They are not broken — they have simply never been put in a
        cohort — and keeping them in one place is how somebody gets to them.
      */}
      <Panel>
        <PanelHeader
          title={`Waiting to be placed (${matchingUnplaced.length}${matchingUnplaced.length === unplaced.length ? "" : ` of ${unplaced.length}`})`}
          description="Student accounts that are in no cohort and on no school's staff team. They can sign in, but every class list on their dashboard is empty."
        />
        {matchingUnplaced.length === 0 ? (
          <PanelEmpty>
            {unplaced.length === 0
              ? "Every student account belongs somewhere."
              : "No student waiting to be placed matches that filter."}
          </PanelEmpty>
        ) : (
          <div className="divide-y divide-border">
            {matchingUnplaced.map((user) => (
              <PanelRowLine key={user.id}>
                <div className="min-w-0">
                  <p className="flex items-center gap-2 text-sm font-medium">
                    <Users
                      className="size-4 shrink-0 text-muted-foreground"
                      aria-hidden
                    />
                    {user.displayName || "—"}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">
                    {user.email}
                  </p>
                </div>
                <span className="shrink-0 text-xs text-muted-foreground">
                  Signed up {new Date(user.createdAt).toLocaleDateString()}
                </span>
              </PanelRowLine>
            ))}
          </div>
        )}
      </Panel>
    </div>
  );
}
