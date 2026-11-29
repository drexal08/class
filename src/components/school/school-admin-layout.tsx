"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  CalendarRange,
  GraduationCap,
  RotateCcw,
  Settings,
  Upload,
  Users,
} from "lucide-react";

import { ConsoleSidebar } from "@/components/school/console-sidebar";
import { CodesTab } from "@/components/school/admin-console/codes-tab";
import { CohortsTab } from "@/components/school/admin-console/cohorts-tab";
import { DisputesTab } from "@/components/school/admin-console/disputes-tab";
import { ImportsTab } from "@/components/school/admin-console/imports-tab";
import { PromotionTab } from "@/components/school/admin-console/promotion-tab";
import { SettingsTab } from "@/components/school/admin-console/settings-tab";
import { TeachersTab } from "@/components/school/admin-console/teachers-tab";
import { TermsTab } from "@/components/school/admin-console/terms-tab";
import type {
  AdminTab,
  Cohort,
  DisputeRecord,
  Member,
  School,
  TermRecord,
} from "@/components/school/admin-console/types";
import type { ImportReadiness } from "@/lib/sdms/import-target";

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
    <div className="console-ui flex min-h-[calc(100vh-4rem)] items-start">
      <ConsoleSidebar
        label="School admin navigation"
        title={school.name}
        subtitle={school.slug}
        items={TABS.map((tab) => ({
          value: tab.value,
          label: tab.label,
          icon: tab.icon,
        }))}
        active={activeTab}
        onSelect={(value) => goToTab(value as AdminTab)}
        collapsed={sidebarCollapsed}
        onToggle={() => setSidebarCollapsed(!sidebarCollapsed)}
        footer={
          <div className="text-center text-xs text-muted-foreground">
            {cohorts.length} cohort{cohorts.length !== 1 ? "s" : ""} &bull;{" "}
            {members.filter((member) => member.status === "ACTIVE").length} active
            teachers
          </div>
        }
      />

      <main className="min-w-0 flex-1 p-4 sm:p-6 lg:p-8">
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
            {activeTab === "codes" && (
              <CodesTab schoolCode={school.joinCodes[0]?.code ?? null} cohorts={cohorts} />
            )}
            {activeTab === "terms" && <TermsTab schoolId={school.id} terms={terms} />}
            {activeTab === "promotion" && <PromotionTab cohorts={cohorts} />}
            {activeTab === "settings" && <SettingsTab school={school} />}
          </div>
        </div>
      </main>
    </div>
  );
}
