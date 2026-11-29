"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { ChevronLeft, ChevronRight, ChevronUp, ChevronDown, Users, GraduationCap, AlertTriangle, Upload, RotateCcw, Settings, ArrowRight, Copy, Calendar, CalendarRange } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { CohortImport } from "@/components/cohort/cohort-import";
import { TermManager } from "@/components/admin/term-manager";
import { DisputeQueue } from "@/components/school/dispute-queue";
import { ImportHistory } from "@/components/school/import-history";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { ImportReadiness } from "@/lib/sdms/import-target";

import { Separator } from "@/components/ui/separator";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { promoteCohortAction } from "@/lib/actions/promotion-action";
import { rotateCohortCodeAction } from "@/lib/actions/cohort-actions";
import {
  promoteSchoolTeacherAction,
  reviewTeacherJoinAction,
} from "@/lib/actions/school-admin-actions";
import { EMPTY_ACTION_STATE, type ActionState } from "@/lib/types";
import { useActionState, useState, useTransition } from "react";

type AdminTab =
  | "teachers"
  | "cohorts"
  | "disputes"
  | "imports"
  | "codes"
  | "terms"
  | "settings"
  | "promotion";

const TABS: { value: AdminTab; label: string; icon: React.ReactNode; description: string }[] = [
  { value: "teachers", label: "Teachers", icon: <Users className="h-4 w-4" />, description: "Manage teacher memberships and approvals" },
  { value: "cohorts", label: "Cohorts", icon: <GraduationCap className="h-4 w-4" />, description: "View and manage cohorts" },
  { value: "disputes", label: "Disputes", icon: <AlertTriangle className="h-4 w-4" />, description: "Handle claim disputes" },
  { value: "imports", label: "Imports", icon: <Upload className="h-4 w-4" />, description: "Upload workbooks and review past imports" },
  { value: "codes", label: "Join Codes", icon: <RotateCcw className="h-4 w-4" />, description: "Manage school and cohort join codes" },
  { value: "terms", label: "Terms", icon: <CalendarRange className="h-4 w-4" />, description: "Set up the reporting periods grades and attendance run in" },
  { value: "promotion", label: "Promotion", icon: <ArrowRight className="h-4 w-4" />, description: "Promote cohorts to next academic year" },
  { value: "settings", label: "Settings", icon: <Settings className="h-4 w-4" />, description: "School configuration" },
];

interface School {
  id: string;
  name: string;
  slug: string;
  isLegacy: boolean;
  disabledAt: Date | null;
  joinCodes: Array<{ code: string }>;
  requiresApproval: boolean;
}

interface Cohort {
  id: string;
  label: string;
  grade: string;
  combination: { name: string };
  academicYear: number;
  _count: { members: number; courses: number };
  joinCodes: Array<{ code: string }>;
}

interface Member {
  id: string;
  userId: string;
  role: "ADMIN" | "TEACHER";
  status: "PENDING" | "ACTIVE" | "SUSPENDED";
  user: { displayName: string | null; email: string; studentCode: string | null };
}

interface SchoolAdminLayoutProps {
  school: School;
  cohorts: Cohort[];
  members: Member[];
  importReadiness: ImportReadiness;
  terms: TermRecord[];
  disputes: DisputeRecord[];
}

interface TermRecord {
  id: string;
  academicYear: string;
  name: string;
  startsOn: Date;
  endsOn: Date;
  isActive: boolean;
}

interface DisputeRecord {
  id: string;
  code: string;
  note: string | null;
  createdAt: Date;
  member: {
    id: string;
    cohortId: string;
    cohort: {
      label: string;
      members: Array<{
        id: string;
        user: {
          studentCode: string | null;
          displayName: string | null;
          nameAsImported: string | null;
        };
      }>;
    };
    user: {
      studentCode: string | null;
      displayName: string | null;
      nameAsImported: string | null;
    };
  };
}

export function SchoolAdminLayout({
  school,
  cohorts,
  members,
  importReadiness,
  terms,
  disputes,
}: SchoolAdminLayoutProps) {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const router = useRouter();
  const searchParams = useSearchParams();

  // The tab lives in the URL so a teacher can be sent straight to one part of
  // the console — "set up a term" is a link in an empty state, not a hint.
  const requestedTab = searchParams.get("tab");
  const activeTab: AdminTab = TABS.some((tab) => tab.value === requestedTab)
    ? (requestedTab as AdminTab)
    : "teachers";
  const activeTabConfig = TABS.find((tab) => tab.value === activeTab)!;

  function goToTab(tab: AdminTab) {
    const params = new URLSearchParams(searchParams.toString());
    params.set("school", school.id);
    params.set("tab", tab);
    // The cohort filter belongs to the cohort tab only.
    params.delete("cohort");
    router.push(`/admin?${params.toString()}`);
  }

  return (
    <div className="flex h-full min-h-screen">
      {/* Sidebar */}
      <aside
        className={cn(
          "flex flex-col border-r border-border bg-card transition-all duration-200",
          sidebarCollapsed ? "w-16" : "w-52"
        )}
        aria-label="School admin navigation"
      >
        {/* Header */}
        <div className={cn("flex items-center justify-between h-16 px-4 border-b border-border", sidebarCollapsed && "justify-center")}>
          {!sidebarCollapsed && (
            <div className="flex-1 min-w-0">
              <p className="font-semibold text-lg truncate">{school.name}</p>
              <p className="text-xs text-muted-foreground truncate">{school.slug}</p>
            </div>
          )}
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8"
            onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
            aria-label={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-expanded={!sidebarCollapsed}
          >
            {sidebarCollapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </Button>
        </div>

        {/* Navigation */}
        <nav className="flex-1 overflow-y-auto p-3" aria-label="Main navigation">
          <div className="space-y-1">
            {TABS.map((tab) => (
                <Button
                  key={tab.value}
                  variant={activeTab === tab.value ? "default" : "ghost"}
                  className={cn(
                    "w-full justify-start gap-3 transition-colors",
                    sidebarCollapsed && "justify-center px-2"
                  )}
                  onClick={() => goToTab(tab.value)}
                  aria-current={activeTab === tab.value ? "page" : undefined}
                  title={sidebarCollapsed ? tab.label : undefined}
                >
                  <span className="flex-shrink-0">{tab.icon}</span>
                  {!sidebarCollapsed && <span className="font-medium">{tab.label}</span>}
                </Button>
              ))}
            </div>
          </nav>

        {/* Footer */}
        <div className={cn("p-3 border-t border-border", sidebarCollapsed && "hidden")}>
          <div className="text-xs text-muted-foreground text-center">
            {cohorts.length} cohort{cohorts.length !== 1 ? "s" : ""} &bull; {members.filter(m => m.status === "ACTIVE").length} active teachers
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 overflow-auto p-6 lg:p-8">
        <div className="max-w-7xl mx-auto space-y-6">
          {/* Header */}
          <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
            <div>
              <h1 className="text-2xl font-semibold tracking-tight">{activeTabConfig.label}</h1>
              <p className="mt-1 text-sm text-muted-foreground">{activeTabConfig.description}</p>
            </div>
          </div>

          {/* Tab Content */}
          <div className="space-y-6">
            {activeTab === "teachers" && <TeachersTab schoolId={school.id} members={members} requiresApproval={school.requiresApproval} />}
            {activeTab === "cohorts" && <CohortsTab cohorts={cohorts} />}
            {activeTab === "disputes" && <DisputesTab disputes={disputes} />}
            {activeTab === "imports" && (
              <ImportsTab
                schoolId={school.id}
                cohorts={cohorts}
                importReadiness={importReadiness}
              />
            )}
            {activeTab === "codes" && <CodesTab schoolCode={school.joinCodes[0]?.code ?? null} cohorts={cohorts} />}
            {activeTab === "terms" && <TermsTab schoolId={school.id} terms={terms} />}
            {activeTab === "promotion" && <PromotionTab cohorts={cohorts} />}
            {activeTab === "settings" && <SettingsTab school={school} />}
          </div>
        </div>
      </main>
    </div>
  );
}

function TeachersTab({ schoolId, members, requiresApproval }: { schoolId: string; members: Member[]; requiresApproval: boolean }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function review(memberId: string, decision: "ACTIVE" | "REJECTED") {
    startTransition(async () => {
      const result = await reviewTeacherJoinAction(schoolId, memberId, decision);
      if (result.error) toast.error(result.error);
      else toast.success(decision === "ACTIVE" ? "Teacher approved" : "Request rejected");
      router.refresh();
    });
  }

  function promote(memberId: string) {
    startTransition(async () => {
      const result = await promoteSchoolTeacherAction(schoolId, memberId);
      if (result.error) toast.error(result.error);
      else toast.success("Teacher promoted to admin");
      router.refresh();
    });
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <CardTitle className="flex items-center gap-2"><Users className="h-5 w-5" /> Staff</CardTitle>
            <CardDescription>
              Teachers join with the school code. Pending requests require approval, and active
              teachers can be promoted to admin.
            </CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant={requiresApproval ? "success" : "secondary"}>
              {requiresApproval ? "Approval required" : "Auto-approve"}
            </Badge>
          </div>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            {members.map((member: Member) => (
              <div key={member.id} className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-lg border border-border">
                <div className="flex items-center gap-4">
                  <div className="w-10 h-10 rounded-full bg-secondary flex items-center justify-center">
                    {member.user.displayName?.[0]?.toUpperCase() || member.user.email[0].toUpperCase()}
                  </div>
                  <div>
                    <p className="font-medium">{member.user.displayName || member.user.email}</p>
                    <p className="text-sm text-muted-foreground">{member.user.email}</p>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <Badge variant={member.status === "ACTIVE" ? "success" : member.status === "PENDING" ? "warning" : "secondary"}>
                    {member.status}
                  </Badge>
                  <Badge variant={member.role === "ADMIN" ? "default" : "outline"}>
                    {member.role}
                  </Badge>
                  {member.status === "PENDING" && (
                    <div className="flex gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={pending}
                        onClick={() => review(member.id, "ACTIVE")}
                      >
                        Approve
                      </Button>
                      <Button
                        variant="destructive"
                        size="sm"
                        disabled={pending}
                        onClick={() => review(member.id, "REJECTED")}
                      >
                        Reject
                      </Button>
                    </div>
                  )}
                  {member.status === "ACTIVE" && member.role === "TEACHER" && (
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={pending}
                      onClick={() => promote(member.id)}
                    >
                      Promote to Admin
                    </Button>
                  )}
                </div>
              </div>
            ))}
            {members.length === 0 && (
              <div className="text-center py-8 text-muted-foreground">
                No teachers yet. Share the school code to invite teachers.
              </div>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function CohortsTab({ cohorts }: { cohorts: Cohort[] }) {
  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><GraduationCap className="h-5 w-5" /> Cohorts ({cohorts.length})</CardTitle>
          <CardDescription>All cohorts in this school. Click to view details.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            {cohorts.map((cohort: Cohort) => (
              <div key={cohort.id} className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-lg border border-border hover:bg-secondary/50 transition-colors">
                <div>
                  <p className="font-medium">{cohort.label}</p>
                  <p className="text-sm text-muted-foreground">
                    {cohort.grade} &bull; {cohort.combination.name} &bull; {cohort.academicYear}/{cohort.academicYear + 1}
                    &bull; {cohort._count.members} students &bull; {cohort._count.courses} courses
                  </p>
                </div>
                <div className="flex gap-2">
                  <code className="rounded bg-secondary px-2 py-1 font-mono text-sm">
                    {cohort.joinCodes[0]?.code ?? "—"}
                  </code>
                  <Button variant="outline" size="sm" onClick={() => window.location.href = `/admin/cohort/${cohort.id}`}>
                    Open
                  </Button>
                </div>
              </div>
            ))}
            {cohorts.length === 0 && (
              <div className="text-center py-8 text-muted-foreground">
                No cohorts yet. Import a spreadsheet to create cohorts.
              </div>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

/**
 * The claim disputes waiting on an admin.
 *
 * A student who signs in with a number that is not theirs files a dispute
 * instead of taking the class. Until the admin releases the code, the student
 * cannot sign in, so this queue is the whole reason their account works again.
 */
function DisputesTab({ disputes }: { disputes: DisputeRecord[] }) {
  return (
    <div className="space-y-6">
      <DisputeQueue
        disputes={disputes.map((dispute) => ({
          id: dispute.id,
          code: dispute.code,
          note: dispute.note,
          createdAt: dispute.createdAt.toISOString(),
          cohortId: dispute.member.cohortId,
          cohortLabel: dispute.member.cohort.label,
          member: { id: dispute.member.id, user: dispute.member.user },
          candidates: dispute.member.cohort.members
            .filter((candidate) => candidate.id !== dispute.member.id)
            .map((candidate) => ({
              id: candidate.id,
              studentCode: candidate.user.studentCode,
              displayName: candidate.user.displayName,
              nameAsImported: candidate.user.nameAsImported,
            })),
        }))}
      />
    </div>
  );
}

function ImportsTab({
  schoolId,
  cohorts,
  importReadiness,
}: {
  schoolId: string;
  cohorts: Cohort[];
  importReadiness: ImportReadiness;
}) {
  const [historyCohortId, setHistoryCohortId] = useState("");
  const selectedCohortId = historyCohortId || cohorts[0]?.id || "";

  return (
    <div className="space-y-6">
      <CohortImport schoolId={schoolId} readiness={importReadiness} />

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <GraduationCap className="h-5 w-5" /> Cohorts in this school
          </CardTitle>
          <CardDescription>
            Open a cohort to import a single class workbook or review its roster.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {cohorts.length === 0 ? (
            <p className="rounded-lg border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">
              No cohorts yet. The first workbook you import creates them.
            </p>
          ) : (
            <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border">
              {cohorts.map((cohort) => (
                <li
                  key={cohort.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                >
                  <div>
                    <p className="font-medium">{cohort.label}</p>
                    <p className="text-sm text-muted-foreground">
                      {cohort.grade} &bull; {cohort.combination.name} &bull;{" "}
                      {cohort.academicYear}/{cohort.academicYear + 1} &bull;{" "}
                      {cohort._count.members} students
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <code className="rounded bg-secondary px-2 py-1 font-mono text-sm">
                      {cohort.joinCodes[0]?.code ?? "—"}
                    </code>
                    <Button asChild variant="outline" size="sm">
                      <Link href={`/admin/cohort/${cohort.id}`}>Open</Link>
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {selectedCohortId && (
        <div className="space-y-3">
          {cohorts.length > 1 && (
            <div className="flex items-center gap-3">
              <Label htmlFor="import-history-cohort" className="whitespace-nowrap">
                History for
              </Label>
              <Select
                value={selectedCohortId}
                onValueChange={setHistoryCohortId}
              >
                <SelectTrigger id="import-history-cohort" className="w-64">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {cohorts.map((cohort) => (
                    <SelectItem key={cohort.id} value={cohort.id}>
                      {cohort.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          <ImportHistory key={selectedCohortId} cohortId={selectedCohortId} />
        </div>
      )}
    </div>
  );
}

function CodesTab({ schoolCode, cohorts }: { schoolCode: string | null; cohorts: Cohort[] }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  async function copy(code: string | null, label: string) {
    if (!code) {
      toast.error(`No ${label} code yet`);
      return;
    }
    try {
      await navigator.clipboard.writeText(code);
      toast.success(`${label} code copied`);
    } catch (error) {
      console.error("[school-console] could not copy the code", error);
      toast.error("Could not copy the code");
    }
  }

  function rotateCohortCode(cohortId: string, label: string) {
    startTransition(async () => {
      const result = await rotateCohortCodeAction(cohortId);
      if (result.error) toast.error(result.error);
      else toast.success(`${label} code rotated`);
      router.refresh();
    });
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><RotateCcw className="h-5 w-5" /> Join Codes</CardTitle>
          <CardDescription>Share the school code with teachers, and the cohort codes with students</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            <div className="p-4 rounded-lg border border-border">
              <div className="flex items-center justify-between">
                <div>
                  <p className="font-medium">School Join Code</p>
                  <p className="text-sm text-muted-foreground">
                    Permanent code teachers use to join this school
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <code className="rounded bg-secondary px-3 py-1 font-mono text-lg">{schoolCode ?? "—"}</code>
                  <Button variant="outline" size="sm" onClick={() => void copy(schoolCode, "School")}>
                    <Copy className="mr-2 h-4 w-4" aria-hidden />
                    Copy
                  </Button>
                </div>
              </div>
            </div>

            <Separator />

            <div>
              <h4 className="font-medium mb-3">Cohort Join Codes</h4>
              <div className="space-y-2">
                {cohorts.map((cohort: Cohort) => (
                  <div key={cohort.id} className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-lg border border-border">
                    <div>
                      <p className="font-medium">{cohort.label}</p>
                      <p className="text-sm text-muted-foreground">{cohort._count.members} students</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <code className="rounded bg-secondary px-3 py-1 font-mono">{cohort.joinCodes[0]?.code ?? "—"}</code>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={pending}
                        onClick={() => rotateCohortCode(cohort.id, cohort.label)}
                      >
                        Rotate
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => void copy(cohort.joinCodes[0]?.code ?? null, cohort.label)}
                      >
                        <Copy className="mr-2 h-4 w-4" aria-hidden />
                        Copy
                      </Button>
                    </div>
                  </div>
                ))}
                {cohorts.length === 0 && (
                  <p className="text-muted-foreground text-center py-4">No cohorts yet</p>
                )}
              </div>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function TermsTab({ schoolId, terms }: { schoolId: string; terms: TermRecord[] }) {
  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <CalendarRange className="h-5 w-5" /> Reporting terms
          </CardTitle>
          <CardDescription>
            Grades, attendance and report cards are all recorded against a term.
            Exactly one term is active at a time and it is the default whenever a
            gradebook or register is opened.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <TermManager terms={terms} schoolId={schoolId} />
        </CardContent>
      </Card>
    </div>
  );
}

function SettingsTab({ school }: { school: School }) {
  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Settings className="h-5 w-5" /> School Settings</CardTitle>
          <CardDescription>Configure school details and policies</CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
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
                <p className="font-medium">Teacher Approval Required</p>
                <p className="text-sm text-muted-foreground">Teachers must be approved by an admin before accessing the school</p>
              </div>
              <Button variant="outline" size="sm">{school.requiresApproval ? "Enabled" : "Disabled"}</Button>
            </div>

            <div className="flex items-center justify-between">
              <div className="space-y-1">
                <p className="font-medium">Legacy School</p>
                <p className="text-sm text-muted-foreground">Legacy schools contain migrated data from before school tenancy</p>
              </div>
              <Badge variant={school.isLegacy ? "secondary" : "outline"}>
                {school.isLegacy ? "Yes" : "No"}
              </Badge>
            </div>

            <div className="flex items-center justify-between">
              <div className="space-y-1">
                <p className="font-medium">School Status</p>
                <p className="text-sm text-muted-foreground">Disabled schools block sign-in but preserve data</p>
              </div>
              <Badge variant={school.disabledAt ? "danger" : "success"}>
                {school.disabledAt ? "Disabled" : "Active"}
              </Badge>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function PromotionTab({ cohorts }: { cohorts: Cohort[] }) {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(
    promoteCohortAction,
    EMPTY_ACTION_STATE,
  );
  const [expandedCohortId, setExpandedCohortId] = useState<string | null>(null);

  const sortedCohorts = [...cohorts].sort((a, b) => a.label.localeCompare(b.label));

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><ArrowRight className="h-5 w-5" /> Promote Cohorts</CardTitle>
          <CardDescription>
            Create the next academic year cohorts by promoting current cohorts. Members are copied idempotently,
            source members are marked as MOVED, and homeroom enrollments are synced.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          {state.error && <div className="rounded-lg bg-destructive/10 border border-destructive/20 p-4 text-destructive">{state.error}</div>}
          {state.success && <div className="rounded-lg bg-success/10 border border-success/20 p-4 text-success">Cohort promoted successfully!</div>}

          <div className="space-y-4">
            {sortedCohorts.map((cohort) => (
              <div key={cohort.id} className="rounded-lg border border-border overflow-hidden">
                <button
                  type="button"
                  className="flex w-full items-center justify-between p-4 bg-secondary/50 text-left hover:bg-secondary"
                  aria-expanded={expandedCohortId === cohort.id}
                  onClick={() => setExpandedCohortId(expandedCohortId === cohort.id ? null : cohort.id)}
                >
                  <div className="flex items-center gap-3">
                    <Calendar className="h-5 w-5 text-muted-foreground" />
                    <div>
                      <p className="font-medium">{cohort.label}</p>
                      <p className="text-sm text-muted-foreground">
                        {cohort.grade} &bull; {cohort.combination.name} &bull; {cohort.academicYear}/{cohort.academicYear + 1}
                        &bull; {cohort._count.members} students
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <Badge variant="outline">{cohort.academicYear}</Badge>
                    <span className="text-muted-foreground">→</span>
                    <Badge variant="default">{cohort.academicYear + 1}</Badge>
                    {expandedCohortId === cohort.id ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                  </div>
                </button>

                {expandedCohortId === cohort.id && (
                  <form action={formAction} className="p-4 space-y-4 border-t border-border">
                    <input type="hidden" name="sourceCohortId" value={cohort.id} />
                    <input type="hidden" name="destinationAcademicYear" value={cohort.academicYear + 1} />

                    <div className="grid gap-4 sm:grid-cols-2">
                      <div className="space-y-2">
                        <Label htmlFor={`dest-label-${cohort.id}`}>Destination Label</Label>
                        <Input
                          id={`dest-label-${cohort.id}`}
                          name="destinationLabel"
                          required
                          maxLength={120}
                          defaultValue={cohort.label}
                          placeholder="e.g., S5A, 10B"
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor={`dest-grade-${cohort.id}`}>Destination Grade</Label>
                        <Input
                          id={`dest-grade-${cohort.id}`}
                          name="destinationGrade"
                          required
                          maxLength={20}
                          defaultValue={cohort.grade}
                          placeholder="e.g., S5, Year 10"
                        />
                      </div>
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor={`dest-combo-${cohort.id}`}>Combination</Label>
                      <Input
                        id={`dest-combo-${cohort.id}`}
                        name="destinationCombinationId"
                        required
                        defaultValue={cohort.combination.name}
                        placeholder="Combination name"
                      />
                      <p className="text-xs text-muted-foreground">Combination ID (not name). Use the combination short name or ID.</p>
                    </div>

                    <div className="flex items-center gap-2">
                      <input type="checkbox" id={`retain-teacher-${cohort.id}`} name="retainHomeroomTeacher" />
                      <Label htmlFor={`retain-teacher-${cohort.id}`} className="mb-0">
                        Retain homeroom teacher (if current cohort has one)
                      </Label>
                    </div>

                    <div className="flex gap-2">
                      <Button type="submit" disabled={pending} className="w-full sm:w-auto">
                        {pending ? "Promoting…" : `Promote to ${cohort.academicYear + 1}`}
                      </Button>
                      <Button type="button" variant="outline" onClick={() => setExpandedCohortId(null)}>
                        Cancel
                      </Button>
                    </div>
                  </form>
                )}
              </div>
            ))}
            {cohorts.length === 0 && (
              <div className="text-center py-8 text-muted-foreground">
                No cohorts available to promote. Create a cohort first.
              </div>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}