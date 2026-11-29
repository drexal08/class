"use client";

import { useState } from "react";
import { BookOpen, Building2, GraduationCap, Loader2, Search, Users } from "lucide-react";

import { Panel, PanelEmpty, PanelHeader, PanelRowLine } from "@/components/platform/panel";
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
};

/** Search across everything on the platform. */
export function GlobalSearch() {
  const [query, setQuery] = useState("");
  const [type, setType] = useState<SearchType>("all");
  const [results, setResults] = useState<SearchResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSearch() {
    const trimmed = query.trim();
    if (!trimmed) return;
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ q: trimmed, type, limit: "25" });
      const response = await fetch(`/api/platform/search?${params.toString()}`);
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as {
          error?: string;
        } | null;
        throw new Error(body?.error ?? `The search failed (${response.status})`);
      }
      setResults((await response.json()) as SearchResult);
    } catch (cause) {
      setResults(null);
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setLoading(false);
    }
  }

  const found =
    (results?.schools?.length ?? 0) +
    (results?.users?.length ?? 0) +
    (results?.cohorts?.length ?? 0) +
    (results?.courses?.length ?? 0);

  return (
    <Panel>
      <PanelHeader
        title="Search the platform"
        description="Look for a school, an account, a cohort or a class by any part of its name."
      />
      <div className="grid gap-3 border-b border-border px-4 py-4 sm:grid-cols-[1fr_auto_auto] sm:items-end">
        <div className="space-y-1.5">
          <Label htmlFor="global-search">Search</Label>
          <div className="relative">
            <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              id="global-search"
              placeholder="A name, an email, a student number…"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") void handleSearch();
              }}
              className="pl-9"
            />
          </div>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="search-type">Kind</Label>
          <Select
            value={type}
            onValueChange={(value) => setType(value as SearchType)}
          >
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
        <Button onClick={handleSearch} disabled={loading || !query.trim()}>
          {loading ? <Loader2 className="animate-spin" /> : <Search />}
          Search
        </Button>
      </div>

      {error ? (
        <p className="border-b border-border bg-danger-muted px-4 py-3 text-sm text-danger">
          {error}
        </p>
      ) : null}

      {results ? (
        found === 0 ? (
          <PanelEmpty>Nothing matched that search.</PanelEmpty>
        ) : (
          <div className="divide-y divide-border">
            {results.schools && results.schools.length > 0 ? (
              <ResultSection
                title={`Schools (${results.schools.length})`}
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
                title={`Accounts (${results.users.length})`}
                icon={<Users className="size-4" />}
                items={results.users}
                renderItem={(user) => (
                  <>
                    <div className="min-w-0">
                      <p className="text-sm font-medium">
                        {user.displayName ?? "—"}
                      </p>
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
                title={`Cohorts (${results.cohorts.length})`}
                icon={<GraduationCap className="size-4" />}
                items={results.cohorts}
                renderItem={(cohort) => (
                  <>
                    <div className="min-w-0">
                      <p className="text-sm font-medium">{cohort.label}</p>
                      <p className="text-xs text-muted-foreground">
                        {cohort.grade} · {cohort.combination.name} ·{" "}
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
                title={`Classes (${results.courses.length})`}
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
        )
      ) : (
        <PanelEmpty>
          Type something above and press Search.
        </PanelEmpty>
      )}
    </Panel>
  );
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
      <h3 className="flex items-center gap-2 border-b border-border px-4 py-2 text-xs font-semibold uppercase tracking-[0.08em] text-muted-foreground">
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
