/**
 * Which slice of the notification history a page shows.
 *
 * The feed is a window, not the whole history: a term's worth of marks and
 * attendance can run to hundreds of rows, and a page that renders all of them
 * is slow and unreadable. The arithmetic lives here so an out-of-range page
 * (a stale link, a hand-typed `?page=99`) clamps to the last real page instead
 * of rendering an empty list.
 */

export type NotificationPageWindow = {
  /** The page that will actually be shown, one-based. */
  page: number;
  /** At least one even when there are no rows, so the pager is never "0 / 0". */
  pageCount: number;
  /** First row number on the page, one-based; 0 when the history is empty. */
  start: number;
  /** Last row number on the page; 0 when the history is empty. */
  end: number;
  pageSize: number;
};

export function notificationPageWindow(
  total: number,
  requested: number,
  pageSize = 25,
): NotificationPageWindow {
  const size = Math.max(1, Math.floor(pageSize));
  const count = Math.max(0, Math.floor(total));
  const pageCount = Math.max(1, Math.ceil(count / size));
  const page = Math.min(Math.max(1, Math.floor(requested) || 1), pageCount);

  return {
    page,
    pageCount,
    start: count === 0 ? 0 : (page - 1) * size + 1,
    end: Math.min(count, page * size),
    pageSize: size,
  };
}
