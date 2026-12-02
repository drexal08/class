"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export type ConsoleSidebarItem = {
  value: string;
  label: string;
  icon: React.ReactNode;
};

/**
 * The console sidebar.
 *
 * On a phone the rail is icons only — there is not enough width for a label
 * and a panel of content side by side, and a truncated label helps nobody.
 * Every entry keeps an accessible name and a tooltip, so the icon still says
 * what it is.
 *
 * Above the `md` breakpoint the admin can collapse it by hand, and it starts
 * open. The two states are the same rail with different widths, so the icons
 * never move.
 *
 * The rail is fixed under the app header, outside the scroll container's
 * height. A matching spacer keeps the console content beside it as the page
 * scrolls all the way to the bottom.
 */
export function ConsoleSidebar({
  label,
  title,
  subtitle,
  items,
  active,
  onSelect,
  collapsed,
  onToggle,
}: {
  label: string;
  title: string;
  subtitle?: string;
  items: ConsoleSidebarItem[];
  active: string;
  onSelect: (value: string) => void;
  collapsed: boolean;
  onToggle: () => void;
}) {
  return (
    <>
      <div
        aria-hidden="true"
        className={cn(
          "shrink-0 transition-[width] duration-200",
          collapsed ? "w-16" : "w-16 md:w-52",
        )}
      />
      <aside
        className={cn(
          "fixed bottom-0 left-0 top-16 z-30 flex flex-col overflow-hidden border-r border-border bg-background transition-[width] duration-200",
          collapsed ? "w-16" : "w-16 md:w-52",
        )}
        aria-label={label}
      >
      <div
        className={cn(
          "hidden h-16 shrink-0 items-center justify-between border-b border-border px-4 md:flex",
          collapsed && "justify-center",
        )}
      >
        {!collapsed && (
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">{title}</p>
            {subtitle && (
              <p className="truncate text-xs text-muted-foreground">{subtitle}</p>
            )}
          </div>
        )}
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8"
          onClick={onToggle}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          aria-expanded={!collapsed}
        >
          {collapsed ? (
            <ChevronRight className="h-4 w-4" />
          ) : (
            <ChevronLeft className="h-4 w-4" />
          )}
        </Button>
      </div>

      <nav className="flex-1 overflow-y-auto p-2 md:p-3" aria-label="Main navigation">
        <div className="space-y-1">
          {items.map((item) => (
            <Button
              key={item.value}
              variant={active === item.value ? "default" : "ghost"}
              className={cn(
                "w-full gap-3 transition-colors",
                collapsed
                  ? "justify-center px-2"
                  : "justify-center px-2 md:justify-start md:px-4",
              )}
              onClick={() => onSelect(item.value)}
              aria-current={active === item.value ? "page" : undefined}
              aria-label={item.label}
              title={item.label}
            >
              <span className="shrink-0">{item.icon}</span>
              {!collapsed && (
                <span className="hidden font-medium md:inline">{item.label}</span>
              )}
            </Button>
          ))}
        </div>
      </nav>
      </aside>
    </>
  );
}
