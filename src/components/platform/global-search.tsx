"use client";

import { useRef, useState } from "react";
import { BookOpen, Building2, GraduationCap, Loader2, Search, Users } from "lucide-react";

import { Panel, PanelEmpty, PanelHeader, PanelRowLine } from "@/components/ui/panel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

type SearchType = "all" | "schools" | "users" | "cohorts" | "courses";

/**
 * The role filter for accounts.
 *
 * Accounts and cohorts are different kinds of record: an account is a person,
 * a cohort is a group of people in a year of school. Filtering to students
 * therefore narrows the accounts, and the cohort list is untouched by it.
 */
type SearchRole = "all" | "STUDENT" | "TEACHER";

type SearchResult = {
  schools?: Array<{
    id: string;
    name: string;
    slug: string;
    isLegacy: boolean;
    disabledAt: string | null;
    joinCodes: Array<{ code: string }>;
  }>;
  users?: Array<{
    id: string;
    email: string;
    displayName: string | null;
    studentCode: string | null;
    role: string;
    platformRole: string | null;
    authKind: string;
    createdAt: string;
    _count: { enrollments: number; createdCourses: number };
  }>;
  cohorts?: Array<{
    id: string;
    label: string;
    grade: string;
    academicYear: number;
    school: { id: string; name: string };
    combination: { name: string };
    _count: { members: number };
  }>;
  courses?: Array<{
    id: string;
    name: string;
    code: string;
    subject: string | null;
    kind: string;
    school: { id: string; name: string } | null;
    cohort: { id: string; label: string } | null;
    teacher: { displayName: string | null; email: string } | null;
    _count: { enrollments: number };
  }>;
  /** How many records matched in total, per kind. Not capped. */
  totals?: Partial<Record<Exclude<SearchType, "all">, number>>;
};

/** Search across everything on the platform. */
export function GlobalSearch() {
  const [query, setQuery] = useState("");
  const [type, setType] = useState<SearchType>("all");
  const [role, setRole] = useState<SearchRole>("all");
  const [results, setResults] = useState<SearchResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestSequence = useRef(0);

  async function handleSearch(
    searchType = type,
    searchQuery = query,
    searchRole = role,
  ) {
    const trimmed = searchQuery.trim();
    const requestId = requestSequence.current + 1;
    requestSequence.current = requestId;
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        q: trimmed,
        type: searchType,
        role: searchRole,
        limit: "100",
      });
      const response = await fetch(`/api/platform/search?${params.toString()}`);
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as {
          error?: string;
        } | null;
        throw new Error(body?.error ?? `The search failed (${response.status})`);
      }
      const nextResults = (await response.json()) as SearchResult;
      if (requestSequence.current === requestId) setResults(nextResults);
    } catch (cause) {
      if (requestSequence.current === requestId) {
        setResults(null);
        setError(cause instanceof Error ? cause.message : String(cause));
      }
    } finally {
      if (requestSequence.current === requestId) setLoading(false);
    }
  }

  return (
    <Panel>
      <PanelHeader
        title="Search the platform"
        description="Look for a school, an account, a cohort or a class by any part of its name."
      />
      <SearchForm
        query={query}
        onQueryChange={setQuery}
        type={type}
        onTypeChange={(nextType) => {
          setType(nextType);
          void handleSearch(nextType, query, role);
        }}
        role={role}
        onRoleChange={(nextRole) => {
          setRole(nextRole);
          void handleSearch(type, query, nextRole);
        }}
        loading={loading}
        onSearch={() => void handleSearch(type, query, role)}
      />

      {error ? (
        <p className="border-b border-border bg-danger-muted px-4 py-3 text-sm text-danger">
          {error}
        </p>
      ) : null}

      {results ? (
        <SearchResults results={resultsForType(results, type)} />
      ) : (
        <SearchIdle />
      )}
    </Panel>
  );
}

/** The query, the kind of thing to look for, and the button. */
function SearchForm({
  query,
  onQueryChange,
  type,
  onTypeChange,
  role,
  onRoleChange,
  loading,
  onSearch,
}: {
  query: string;
  onQueryChange: (value: string) => void;
  type: SearchType;
  onTypeChange: (value: SearchType) => void;
  role: SearchRole;
  onRoleChange: (value: SearchRole) => void;
  loading: boolean;
  onSearch: () => void;
}) {
  return (
    <div className="grid gap-3 border-b border-border px-4 py-4 sm:grid-cols-[1fr_auto_auto_auto] sm:items-end">
      <div className="space-y-1.5">
        <Label htmlFor="global-search">Search</Label>
        <div className="relative">
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            id="global-search"
            placeholder="A name, an email, a student number…"
            value={query}
            onChange={(event) => onQueryChange(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") onSearch();
            }}
            className="pl-9"
          />
        </div>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="search-type">Kind</Label>
        <Select value={type} onValueChange={(value) => onTypeChange(value as SearchType)}>
          <SelectTrigger id="search-type" className="w-40">
            <SelectValue placeholder="Everything" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Everything</SelectItem>
            <SelectItem value="schools">Schools</SelectItem>
            <SelectItem value="users">Accounts</SelectItem>
            <SelectItem value="cohorts">Cohorts</SelectItem>
            <SelectItem value="courses">Classes</SelectItem>
          </SelectContent>
        </Select>
      </div>
      {/*
        The role filter applies to accounts only. A cohort is a group, not a
        person, so it has no role to filter by and the control is hidden when
        cohorts are what is being searched for.
      */}
      {type === "all" || type === "users" ? (
        <div className="space-y-1.5">
          <Label htmlFor="search-role">Account role</Label>
          <Select value={role} onValueChange={(value) => onRoleChange(value as SearchRole)}>
            <SelectTrigger id="search-role" className="w-40">
              <SelectValue placeholder="Every account" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Every account</SelectItem>
              <SelectItem value="STUDENT">Students</SelectItem>
              <SelectItem value="TEACHER">Teachers</SelectItem>
            </SelectContent>
          </Select>
        </div>
      ) : null}
      <Button onClick={onSearch} disabled={loading}>
        {loading ? <Loader2 className="animate-spin" /> : <Search />}
        Search
      </Button>
    </div>
  );
}

function resultsForType(results: SearchResult, type: SearchType): SearchResult {
  if (type === "all") return results;
  return { [type]: results[type] ?? [], totals: results.totals };
}

/** What came back, grouped by the kind of thing it is. */
function SearchResults({ results }: { results: SearchResult }) {
  const totals = results.totals ?? {};
  const found =
    (results.schools?.length ?? 0) +
    (results.users?.length ?? 0) +
    (results.cohorts?.length ?? 0) +
    (results.courses?.length ?? 0);

  if (found === 0) {
    return <PanelEmpty>Nothing matched that search.</PanelEmpty>;
  }

  return (
    <div className="divide-y divide-border">
      {results.schools && results.schools.length > 0 ? (
        <ResultSection
          title={sectionTitle("Schools", results.schools.length, totals.schools)}
          icon={<Building2 className="size-4" />}
          items={results.schools}
          renderItem={(school) => (
            <>
              <div className="min-w-0">
                <p className="text-sm font-medium">{school.name}</p>
                <p className="text-xs text-muted-foreground">
                  {school.slug} · {school.joinCodes[0]?.code ?? "no code"}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <Badge variant={school.disabledAt ? "danger" : "success"}>
                  {school.disabledAt ? "Disabled" : "Active"}
                </Badge>
                <Badge variant="outline">
                  {school.isLegacy ? "Legacy" : "Standard"}
                </Badge>
              </div>
            </>
          )}
        />
      ) : null}

      {results.users && results.users.length > 0 ? (
        <ResultSection
          title={sectionTitle("Accounts", results.users.length, totals.users)}
          icon={<Users className="size-4" />}
          items={results.users}
          renderItem={(user) => (
            <>
              <div className="min-w-0">
                <p className="text-sm font-medium">{user.displayName ?? "—"}</p>
                <p className="text-xs text-muted-foreground">
                  {user.email}
                  {user.studentCode ? (
                    <span className="ml-1 font-mono">{user.studentCode}</span>
                  ) : null}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <Badge variant="outline">{user.role}</Badge>
                {user.platformRole && user.platformRole !== "USER" ? (
                  <Badge variant="secondary">{user.platformRole}</Badge>
                ) : null}
              </div>
            </>
          )}
        />
      ) : null}

      {results.cohorts && results.cohorts.length > 0 ? (
        <ResultSection
          title={sectionTitle("Cohorts", results.cohorts.length, totals.cohorts)}
          icon={<GraduationCap className="size-4" />}
          items={results.cohorts}
          renderItem={(cohort) => (
            <>
              <div className="min-w-0">
                <p className="text-sm font-medium">{cohort.label}</p>
                <p className="text-xs text-muted-foreground">
                  {/* A cohort is usually named after its grade. */}
                  {cohort.label === cohort.grade ? null : `${cohort.grade} · `}
                  {cohort.combination.name} ·{" "}
                  {cohort.academicYear}/{cohort.academicYear + 1} ·{" "}
                  {cohort.school.name}
                </p>
              </div>
              <Badge variant="outline" className="shrink-0">
                {cohort._count.members} students
              </Badge>
            </>
          )}
        />
      ) : null}

      {results.courses && results.courses.length > 0 ? (
        <ResultSection
          title={sectionTitle("Classes", results.courses.length, totals.courses)}
          icon={<BookOpen className="size-4" />}
          items={results.courses}
          renderItem={(course) => (
            <>
              <div className="min-w-0">
                <p className="text-sm font-medium">{course.name}</p>
                <p className="text-xs text-muted-foreground">
                  {course.code} · {course.subject ?? "no subject"}
                  {course.school ? ` · ${course.school.name}` : ""}
                </p>
              </div>
              <Badge variant="outline" className="shrink-0">
                {course.kind}
              </Badge>
            </>
          )}
        />
      ) : null}
    </div>
  );
}

/**
 * How many matched, and how many are shown.
 *
 * The rows on screen are capped, so the count of rows is not the count of
 * matches. Saying "Accounts (25)" when 65 accounts matched is the sort of
 * quiet lie that makes an operator distrust every other number in the
 * console, so the total is always the real one.
 */
function sectionTitle(label: string, shown: number, total?: number): string {
  if (total === undefined || total === shown) return `${label} (${shown})`;
  return `${label} (${shown} of ${total})`;
}

/** The panel before anything has been searched for. */
function SearchIdle() {
  return <PanelEmpty>Type something above and press Search.</PanelEmpty>;
}

function ResultSection<T>({
  title,
  icon,
  items,
  renderItem,
}: {
  title: string;
  icon: React.ReactNode;
  items: T[];
  renderItem: (item: T) => React.ReactNode;
}) {
  return (
    <section>
      <h3 className="micro-label flex items-center gap-2 border-b border-border px-4 py-2">
        {icon}
        {title}
      </h3>
      <div className="divide-y divide-border">
        {items.map((item, index) => (
          <PanelRowLine key={index}>{renderItem(item)}</PanelRowLine>
        ))}
      </div>
    </section>
  );
}
