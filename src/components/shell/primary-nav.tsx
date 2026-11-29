"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Calculator,
  CalendarCheck,
  CalendarDays,
  FileText,
  GraduationCap,
  LayoutGrid,
  ListTodo,
  School,
  ShieldCheck,
  type LucideIcon,
} from "lucide-react";

import type { Role } from "@/generated/prisma/client";
import { cn } from "@/lib/utils";

const LINKS: NavItem[] = [
  { href: "/dashboard", label: "Classes", icon: LayoutGrid },
  { href: "/todo", label: "To-do", icon: ListTodo },
  { href: "/calendar", label: "Calendar", icon: CalendarDays },
];

const STUDENT_LINKS: NavItem[] = [
  { href: "/grades", label: "Grades", icon: GraduationCap },
  { href: "/attendance", label: "Attendance", icon: CalendarCheck },
  { href: "/reports", label: "Reports", icon: FileText },
];

type NavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Matches the paths that belong to this entry, not only its exact URL. */
  matches?: (pathname: string) => boolean;
};

/**
 * The header navigation.
 *
 * On a small screen the labels go and only the icons are left, for every
 * kind of user. Each entry keeps an accessible name and a tooltip, so the
 * icon still says what it is, and the rail scrolls sideways rather than
 * pushing the account menu off the edge.
 *
 * The platform superuser is not a teacher and not a student: their account
 * runs the platform console, so it is the only entry they get.
 */
export function PrimaryNav({
  role,
  isAdmin,
  platformRole,
  schoolHref,
  platformHref,
}: {
  role: Role;
  isAdmin: boolean;
  platformRole?: string;
  schoolHref?: string | null;
  platformHref?: string | null;
}) {
  const pathname = usePathname();
  const isSuperuser = platformRole === "SUPERUSER";
  // The estimator is a student tool; admins keep access so they can inspect it.
  // The platform superuser is neither, so the tool stays closed to them.
  const showBridge = (role === "STUDENT" || isAdmin) && !isSuperuser;
  // Marks and attendance are the student's own record. Teachers reach the same
  // data per class, so these global entries would be empty for them.
  const items: NavItem[] = isSuperuser
    ? []
    : [
        ...LINKS,
        ...(role === "STUDENT" || isAdmin ? STUDENT_LINKS : []),
        ...(showBridge
          ? [
              {
                href: "/bridge",
                label: "CLA Bridge",
                icon: Calculator,
                matches: (path: string) => path.startsWith("/bridge"),
              },
            ]
          : []),
        ...(schoolHref
          ? [
              {
                href: schoolHref,
                label: "School Admin",
                icon: School,
                matches: (path: string) => path.startsWith("/admin"),
              },
            ]
          : []),
      ];

  if (isSuperuser && platformHref) {
    items.push({
      href: platformHref,
      label: "Platform",
      icon: ShieldCheck,
      matches: (path: string) => path.startsWith("/platform"),
    });
  }

  return (
    <nav aria-label="Main" className="flex items-center gap-1 overflow-x-auto">
      {items.map((item) => {
        const active =
          pathname === item.href ||
          item.matches?.(pathname) ||
          (item.href === "/dashboard" && pathname.startsWith("/course"));

        return (
          <Link
            key={item.href}
            href={item.href}
            prefetch
            aria-current={active ? "page" : undefined}
            aria-label={item.label}
            title={item.label}
            className={cn(
              "flex shrink-0 items-center gap-2 rounded-md px-2 py-1.5 text-sm font-medium transition-colors md:px-3",
              active
                ? "bg-secondary text-foreground"
                : "text-muted-foreground hover:bg-secondary hover:text-foreground",
            )}
          >
            <item.icon className="size-4" strokeWidth={1.75} aria-hidden />
            <span className="hidden md:inline">{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
