"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { BellOff, CheckCheck } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  markAllNotificationsReadAction,
  markNotificationReadAction,
} from "@/lib/actions/notification-actions";
import { cn, formatRelative } from "@/lib/utils";

export type NotificationFeedItem = {
  id: string;
  title: string;
  body: string | null;
  linkPath: string | null;
  readAt: Date | null;
  createdAt: Date;
};

/**
 * The notifications, on a page of their own.
 *
 * The bell in the header is a glance: the last few notifications and a way
 * to reach the rest. This is the rest — the whole feed, with room to read it,
 * and the same mark-as-read behaviour the bell has.
 */
export function NotificationsFeed({
  items,
  unread,
  total,
  page,
  pageCount,
  start,
  end,
}: {
  items: NotificationFeedItem[];
  unread: number;
  total: number;
  page: number;
  pageCount: number;
  start: number;
  end: number;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function open(item: NotificationFeedItem) {
    startTransition(async () => {
      if (!item.readAt) await markNotificationReadAction(item.id);
      if (item.linkPath) router.push(item.linkPath);
      else router.refresh();
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {total === 0
            ? "No notifications"
            : `${start}–${end} of ${total}${
                unread > 0 ? ` · ${unread} unread` : ""
              }`}
        </p>
        {unread > 0 && (
          <Button
            variant="outline"
            size="sm"
            disabled={pending}
            onClick={() =>
              startTransition(async () => {
                await markAllNotificationsReadAction();
                router.refresh();
              })
            }
          >
            <CheckCheck className="size-4" aria-hidden />
            Mark all read
          </Button>
        )}
      </div>

      {items.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-lg border border-border px-6 py-16 text-center">
          <BellOff className="size-8 text-muted-foreground" aria-hidden />
          <p className="text-sm font-medium">Nothing here yet</p>
          <p className="text-sm text-muted-foreground">
            Notifications about your classes, your marks and your school will
            appear here.
          </p>
        </div>
      ) : (
        <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border">
          {items.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => open(item)}
                disabled={pending}
                className={cn(
                  "flex w-full flex-col gap-1 px-4 py-3 text-left transition-colors hover:bg-secondary/60 focus-visible:bg-secondary focus-visible:outline-none",
                  !item.readAt && "bg-secondary/40",
                )}
              >
                <span className="flex items-start gap-2">
                  {!item.readAt && (
                    <span
                      className="mt-1.5 size-1.5 shrink-0 rounded-full bg-primary"
                      aria-hidden
                    />
                  )}
                  <span className="text-sm font-medium leading-snug">
                    {item.title}
                  </span>
                </span>
                {item.body && (
                  <span className="pl-3.5 text-sm text-muted-foreground">
                    {item.body}
                  </span>
                )}
                <span className="pl-3.5 text-xs text-muted-foreground">
                  {formatRelative(item.createdAt)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {pageCount > 1 && (
        <nav
          className="flex items-center justify-between gap-3"
          aria-label="Notification pages"
        >
          <Button
            variant="outline"
            size="sm"
            disabled={page <= 1 || pending}
            onClick={() =>
              router.push(page <= 2 ? "/notifications" : `/notifications?page=${page - 1}`)
            }
          >
            Previous
          </Button>
          <span className="text-xs tabular-nums text-muted-foreground">
            Page {page} of {pageCount}
          </span>
          <Button
            variant="outline"
            size="sm"
            disabled={page >= pageCount || pending}
            onClick={() => router.push(`/notifications?page=${page + 1}`)}
          >
            Next
          </Button>
        </nav>
      )}
    </div>
  );
}
