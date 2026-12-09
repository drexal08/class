import "server-only";

import { getCurrentUser } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
import { notificationPageWindow } from "@/lib/notifications/pagination";

export async function listNotifications(limit = 15) {
  const user = await getCurrentUser();
  if (!user) return { items: [], unread: 0 };

  try {
    const [items, unread] = await Promise.all([
      prisma.notification.findMany({
        where: { userId: user.id },
        orderBy: { createdAt: "desc" },
        take: limit,
        select: {
          id: true,
          type: true,
          title: true,
          body: true,
          linkPath: true,
          readAt: true,
          createdAt: true,
        },
      }),
      prisma.notification.count({ where: { userId: user.id, readAt: null } }),
    ]);

    return { items, unread };
  } catch {
    // The bell is decoration; it must never take the page down.
    return { items: [], unread: 0 };
  }
}

/**
 * One page of the notification history.
 *
 * The bell only needs the newest handful; the page of its own is a window over
 * the whole history, so hundreds of old rows cost one page of HTML. The page
 * number is clamped to the real range, which keeps a stale or hand-typed
 * `?page=` value from rendering an empty screen.
 */
export async function listNotificationPage(requestedPage = 1, pageSize = 25) {
  const user = await getCurrentUser();
  if (!user) {
    return {
      items: [],
      unread: 0,
      total: 0,
      ...notificationPageWindow(0, 1, pageSize),
    };
  }

  try {
    const total = await prisma.notification.count({
      where: { userId: user.id },
    });
    const window = notificationPageWindow(total, requestedPage, pageSize);
    const [items, unread] = await Promise.all([
      prisma.notification.findMany({
        where: { userId: user.id },
        orderBy: { createdAt: "desc" },
        skip: (window.page - 1) * window.pageSize,
        take: window.pageSize,
        select: {
          id: true,
          type: true,
          title: true,
          body: true,
          linkPath: true,
          readAt: true,
          createdAt: true,
        },
      }),
      prisma.notification.count({ where: { userId: user.id, readAt: null } }),
    ]);

    return { items, unread, total, ...window };
  } catch {
    // The feed must not take the page down; an empty page is the safe failure.
    return {
      items: [],
      unread: 0,
      total: 0,
      ...notificationPageWindow(0, 1, pageSize),
    };
  }
}
