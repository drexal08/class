"use client";

import { useEffect, useRef } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export type ConsoleSidebarItem = {
  value: string;
  label: string;
  icon: React.ReactNode;
  /**
   * How many things in this part are waiting for the admin.
   *
   * A console is a set of ten equal destinations, which is fine on a wide
   * screen and useless on a phone: the person has to open each one to find
   * out whether it needs them. The count puts the answer in the label.
   */
  count?: number;
};

/**
 * The console sidebar.
 *
 * On a wide screen it is a column: the school or platform name, then the
 * parts of the console, and the admin can collapse it by hand.
 *
 * On a phone a column is the wrong shape. Ten icons in a 64px rail leave no
 * room for a label, and an icon alone asks the person to remember what
 * "Promotion" and "Join Codes" look like. So the same rail turns into a
 * horizontal strip of named tabs pinned under the header: every destination
 * keeps its name, and the content below gets the full width instead of the
 * 64px the rail was taking.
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
  const navRef = useRef<HTMLElement>(null);

  /*
   * A deep link such as `?tab=settings` opens the console on a tab that can
   * sit off the right edge of a phone strip, so the page looks like it landed
   * on Overview. Centre the active tab by scrolling the strip itself only —
   * never the page, which would jump the header out of view.
   */
  useEffect(() => {
    const nav = navRef.current;
    const current = nav?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!nav || !current) return;
    if (!window.matchMedia("(max-width: 767px)").matches) return;

    const target =
      current.offsetLeft - nav.clientWidth / 2 + current.clientWidth / 2;
    nav.scrollTo({ left: Math.max(0, target) });
  }, [active]);

  return (
    <aside
      className={cn(
        "sticky top-16 z-30 flex shrink-0 flex-col border-border bg-background",
        // A phone gets a full-width strip under the header; a wide screen
        // gets the rail that pins itself beside the content.
        "max-md:w-full max-md:border-b",
        "md:h-[calc(100dvh-4rem)] md:overflow-hidden md:border-r md:transition-[width] md:duration-200",
        collapsed ? "md:w-16" : "md:w-52",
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

      <nav
        ref={navRef}
        className={cn(
          "flex-1 overflow-x-auto p-2 md:overflow-y-auto md:p-3",
          // The strip scrolls on a phone. A tab clipped at the edge with no
          // fade reads as the end of the list, not as more to the right.
          "max-md:[mask-image:linear-gradient(to_right,#000_calc(100%-1.5rem),transparent)]",
        )}
        aria-label={`${label} sections`}
      >
        <div className="flex gap-1 max-md:pr-6 md:block md:space-y-1">
          {items.map((item) => (
            <Button
              key={item.value}
              variant={active === item.value ? "default" : "ghost"}
              className={cn(
                "shrink-0 justify-start gap-2 px-3 transition-colors md:w-full md:gap-3",
                collapsed
                  ? "md:justify-center md:px-2"
                  : "md:justify-start md:px-4",
              )}
              onClick={() => onSelect(item.value)}
              aria-current={active === item.value ? "page" : undefined}
              aria-label={
                item.count
                  ? `${item.label}, ${item.count} waiting`
                  : item.label
              }
              title={item.label}
            >
              <span className="shrink-0">{item.icon}</span>
              {/* One of these two is always the visible label: the strip
                  below `md`, the rail above it. */}
              <span className="font-medium md:hidden">{item.label}</span>
              {!collapsed && (
                <span className="hidden font-medium md:inline">
                  {item.label}
                </span>
              )}
              {item.count ? (
                <span
                  className={cn(
                    "ml-1 shrink-0 rounded-full px-1.5 text-xs font-semibold tabular-nums md:ml-auto",
                    active === item.value
                      ? "bg-primary-foreground/20 text-primary-foreground"
                      : "bg-secondary text-secondary-foreground",
                  )}
                >
                  {item.count}
                </span>
              ) : null}
            </Button>
          ))}
        </div>
      </nav>
    </aside>
  );
}
