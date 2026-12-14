"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  CalendarRange,
  BookOpen,
  FileText,
  GraduationCap,
  RotateCcw,
  Settings,
  Upload,
  Users,
} from "lucide-react";

import { ConsoleSidebar } from "@/components/school/console-sidebar";
import { CodesTab } from "@/components/school/admin-console/codes-tab";
import { CurriculumTab } from "@/components/school/admin-console/curriculum-tab";
import { CohortsTab } from "@/components/school/admin-console/cohorts-tab";
import { DisputesTab } from "@/components/school/admin-console/disputes-tab";
import { ImportsTab } from "@/components/school/admin-console/imports-tab";
import { PromotionTab } from "@/components/school/admin-console/promotion-tab";
import { ReportCardsTab } from "@/components/school/admin-console/report-cards-tab";
import { SettingsTab } from "@/components/school/admin-console/settings-tab";
import { TeachersTab } from "@/components/school/admin-console/teachers-tab";
import { TermsTab } from "@/components/school/admin-console/terms-tab";
import type {
  AdminTab,
  Cohort,
  Combination,
  DisputeRecord,
  Member,
  School,
  TermRecord,
} from "@/components/school/admin-console/types";
import type { ImportReadiness } from "@/lib/sdms/import-target";
import type { ReportCardSettings } from "@/lib/school/report-card";

const TABS: {
  value: AdminTab;
  label: string;
  icon: React.ReactNode;
  description: string;
}[] = [
  {
    value: "teachers",
    label: "Teachers",
    icon: <Users className="size-4" />,
    description: "Manage teacher memberships and approvals",
  },
  {
    value: "cohorts",
    label: "Cohorts",
    icon: <GraduationCap className="size-4" />,
    description: "View and manage cohorts",
  },
  {
    value: "disputes",
    label: "Disputes",
    icon: <AlertTriangle className="size-4" />,
    description: "Handle claim disputes",
  },
  {
    value: "imports",
    label: "Imports",
    icon: <Upload className="size-4" />,
    description: "Upload workbooks and review past imports",
  },
  {
    value: "curriculum",
    label: "Subjects",
    icon: <BookOpen className="size-4" />,
    description: "Set core and subsidiary subjects for each stream",
  },
  {
    value: "codes",
    label: "Join Codes",
    icon: <RotateCcw className="size-4" />,
    description: "Manage school and cohort join codes",
  },
  {
    value: "terms",
    label: "Terms",
    icon: <CalendarRange className="size-4" />,
    description: "Set up the reporting periods grades and attendance run in",
  },
  {
    value: "promotion",
    label: "Promotion",
    icon: <ArrowRight className="size-4" />,
    description: "Promote cohorts to next academic year",
  },
  {
    value: "report-cards",
    label: "Report Cards",
    icon: <FileText className="size-4" />,
    description: "The printed report card: template, preview and bulk printing",
  },
  {
    value: "settings",
    label: "Settings",
    icon: <Settings className="size-4" />,
    description: "School configuration",
  },
];

export interface SchoolAdminLayoutProps {
  school: School;
  cohorts: Cohort[];
  members: Member[];
  importReadiness: ImportReadiness;
  terms: TermRecord[];
  disputes: DisputeRecord[];
  /** The printed report card of this school. */
  reportSettings: ReportCardSettings;
  /** The students whose cards can be printed. */
  reportStudents: Array<{
    id: string;
    name: string;
    code: string | null;
    combinationId?: string | null;
  }>;
  /** The school's academic streams, for the promotion form. */
  combinations: Combination[];
  courseSubjects: string[];
}

export function SchoolAdminLayout({
  school,
  cohorts,
  members,
  importReadiness,
  terms,
  disputes,
  reportSettings,
  reportStudents,
  combinations,
  courseSubjects,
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

  /*
   * The things that wait for an admin, counted from data the page already
   * holds. A console of ten equal destinations cannot answer "what needs me
   * today?" on its own; a count on the two parts that queue work can.
   */
  const waiting: Partial<Record<AdminTab, number>> = {
    teachers: members.filter((member) => member.status === "PENDING").length,
    disputes: disputes.length,
  };

  return (
    <div className="console-ui flex min-h-[calc(100dvh-4rem)] flex-col items-start md:flex-row">
      <ConsoleSidebar
        label="School admin navigation"
        title={school.name}
        subtitle={school.slug}
        items={TABS.map((tab) => ({
          value: tab.value,
          label: tab.label,
          icon: tab.icon,
          count: waiting[tab.value],
        }))}
        active={activeTab}
        onSelect={(value) => goToTab(value as AdminTab)}
        collapsed={sidebarCollapsed}
        onToggle={() => setSidebarCollapsed(!sidebarCollapsed)}
      />

      <main className="w-full min-w-0 flex-1 p-4 sm:p-6 lg:p-8">
        <div className="mx-auto max-w-7xl space-y-6">
          <div className="flex flex-col gap-2 border-b border-border pb-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="micro-label">{school.name} · school console</p>
              <h1 className="mt-1 text-2xl font-semibold tracking-tight">
                {activeTabConfig.label}
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                {activeTabConfig.description}
              </p>
            </div>
          </div>

          <div className="space-y-6">
            {activeTab === "teachers" && (
              <TeachersTab
                schoolId={school.id}
                members={members}
                requiresApproval={school.requiresApproval}
                schoolCode={school.joinCodes[0]?.code ?? null}
                subjectOptions={courseSubjects}
              />
            )}
            {activeTab === "cohorts" && <CohortsTab cohorts={cohorts} />}
            {activeTab === "disputes" && <DisputesTab disputes={disputes} />}
            {activeTab === "imports" && (
              <ImportsTab
                schoolId={school.id}
                cohorts={cohorts}
                importReadiness={importReadiness}
              />
            )}
            {activeTab === "curriculum" && (
              <CurriculumTab
                schoolId={school.id}
                combinations={combinations}
                curriculum={reportSettings.curriculum}
                isCornerstone={school.name.toLocaleLowerCase("en").includes("cornerstone leadership academy")}
              />
            )}
            {activeTab === "codes" && (
              <CodesTab schoolCode={school.joinCodes[0]?.code ?? null} cohorts={cohorts} />
            )}
            {activeTab === "terms" && <TermsTab schoolId={school.id} terms={terms} />}
            {activeTab === "promotion" && (
              <PromotionTab cohorts={cohorts} />
            )}
            {activeTab === "report-cards" && (
              <ReportCardsTab
                schoolId={school.id}
                settings={reportSettings}
                terms={terms}
                students={reportStudents}
                cohorts={cohorts}
              />
            )}
            {activeTab === "settings" && <SettingsTab school={school} />}
          </div>
        </div>
      </main>
    </div>
  );
}
