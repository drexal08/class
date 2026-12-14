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

/**
 * The destinations everyone has.
 *
 * The first two are what a person opens the app for, so they keep their
 * names on a phone and lead the rail. The rest are quieter: they keep their
 * place but shrink, so the two that matter are the ones the eye lands on.
 */const LINKS: NavItem[] = [
  { href: "/dashboard", label: "Classes", icon: LayoutGrid, keepLabel: true },
  { href: "/todo", label: "To-do", icon: ListTodo, keepLabel: true },
  { href: "/calendar", label: "Calendar", icon: CalendarDays, quiet: true },
];

/**
 * A student's own record.
 *
 * These are the pages a student opens to look something up rather than to
 * do something, so they sit after the task entries and carry less weight.
 */
const STUDENT_LINKS: NavItem[] = [
  { href: "/grades", label: "Grades", icon: GraduationCap, quiet: true },
  { href: "/attendance", label: "Attendance", icon: CalendarCheck, quiet: true },
  { href: "/reports", label: "Reports", icon: FileText, quiet: true },
];

type NavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Matches the paths that belong to this entry, not only its exact URL. */
  matches?: (pathname: string) => boolean;
  /**
   * Whether the label survives on a small screen.
   *
   * The destinations a person opens the app for keep their names on a
   * phone: a row of unlabelled icons asks them to remember what each one
   * was. The rest stay as icons with an accessible name and a tooltip, so the
   * rail still fits without pushing the account menu off the edge.
   */
  keepLabel?: boolean;
  /**
   * How much weight the entry carries.
   *
   * The main destinations are full size. The ones a person visits to look
   * something up are a step smaller on a wide screen, so the eye lands on
   * where to go next rather than on a row of equal peers.
   */
  quiet?: boolean;
};

/**
 * The header navigation.
 *
 * On a small screen the labels go for the less-used entries and only the
 * icons are left. Each entry keeps an accessible name and a tooltip, so the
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
                quiet: true,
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
                quiet: true,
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
    <nav
      aria-label="Main"
      className={cn(
        "flex min-w-0 items-center gap-1 overflow-x-auto overscroll-x-contain",
        /*
          On a phone the rail is wider than the space beside the logo, so it
          scrolls. A clipped row of icons with no edge treatment reads as the
          end of the list; fading the last few pixels is the cheapest honest
          signal that there is more to the right. It costs no element, no
          JavaScript and no layout.
        */
        "max-md:[mask-image:linear-gradient(to_right,#000_calc(100%-1.5rem),transparent)]",
      )}
    >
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
              /*
                A quiet entry is for looking something up, not for doing
                something. It keeps its place in the rail but sits back, so
                the eye lands on where to go next. The active entry always
                comes forward again.
              */
              item.quiet && !active && "md:text-xs",
            )}
          >
            <item.icon className="size-4" strokeWidth={1.75} aria-hidden />
            <span className={item.keepLabel ? "inline" : "hidden md:inline"}>
              {item.label}
            </span>
          </Link>
        );
      })}
    </nav>
  );
}
