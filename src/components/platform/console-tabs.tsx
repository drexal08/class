"use client";

import {
  BarChart3,
  Building2,
  Cog,
  Database,
  FileText,
  LayoutDashboard,
  Merge,
  Search as SearchIcon,
  Server,
  Upload,
  Users,
  type LucideIcon,
} from "lucide-react";

/** The panels the platform console can show. */
export type PlatformTab =
  | "overview"
  | "schools"
  | "people"
  | "analytics"
  | "audit"
  | "imports"
  | "migration"
  | "search"
  | "account-merge"
  | "data"
  | "settings";

export const PLATFORM_TABS: Array<{
  value: PlatformTab;
  label: string;
  icon: LucideIcon;
  description: string;
}> = [
  {
    value: "overview",
    label: "Overview",
    icon: LayoutDashboard,
    description: "The state of the platform and the things worth doing next",
  },
  {
    value: "schools",
    label: "Schools",
    icon: Building2,
    description: "Every school on the platform, its staff and its classes",
  },
  {
    value: "people",
    label: "People",
    icon: Users,
    description: "The accounts on the platform and the cohorts they belong to",
  },
  {
    value: "analytics",
    label: "Analytics",
    icon: BarChart3,
    description: "How the schools on the platform compare",
  },
  {
    value: "audit",
    label: "Audit Log",
    icon: FileText,
    description: "Everything that has been recorded, newest first",
  },
  {
    value: "imports",
    label: "Imports",
    icon: Upload,
    description: "Every committed workbook import, across all cohorts",
  },
  {
    value: "migration",
    label: "Migration",
    icon: Server,
    description: "Run disposable database migration rehearsals",
  },
  {
    value: "search",
    label: "Search",
    icon: SearchIcon,
    description: "Search across all schools, users, cohorts and classes",
  },
  {
    value: "account-merge",
    label: "Account Merge",
    icon: Merge,
    description: "Find and merge duplicate user accounts",
  },
  {
    value: "data",
    label: "Data",
    icon: Database,
    description: "Remove accounts, classes and schools from the platform",
  },
  {
    value: "settings",
    label: "Settings",
    icon: Cog,
    description: "Global platform configuration",
  },
];

export const PLATFORM_TAB_ICONS: Record<PlatformTab, LucideIcon> = {
  overview: LayoutDashboard,
  schools: Building2,
  people: Users,
  analytics: BarChart3,
  audit: FileText,
  imports: Upload,
  migration: Server,
  search: SearchIcon,
  "account-merge": Merge,
  data: Database,
  settings: Cog,
};
