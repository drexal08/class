import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";

import { NotificationsFeed } from "@/components/shell/notifications-feed";
import { listNotificationPage } from "@/lib/data/notifications";

export const metadata: Metadata = { title: "Notifications" };
export const dynamic = "force-dynamic";

/**
 * Every notification, on a page of its own.
 *
 * The bell in the header shows the last few and drops down; this is the full
 * feed, opened from "View all notifications". The page takes the whole width
 * of the window rather than the narrow reading column, because a
 * notification with a paragraph in it needs room to be read.
 */
export default async function NotificationsPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const { page } = await searchParams;
  const feed = await listNotificationPage(
    Number.parseInt(page ?? "1", 10),
  );

  return (
    <div className="w-full px-4 py-6 sm:px-6 lg:px-8">
      <div className="mb-6 flex items-center justify-between gap-3 border-b border-border pb-4">
        <div>
          <p className="micro-label">Your account</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight">
            Notifications
          </h1>
        </div>
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-1 text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
        >
          <ArrowLeft className="size-4" aria-hidden />
          Back to your classes
        </Link>
      </div>

      <NotificationsFeed
        items={feed.items}
        unread={feed.unread}
        total={feed.total}
        page={feed.page}
        pageCount={feed.pageCount}
        start={feed.start}
        end={feed.end}
      />
    </div>
  );
}
