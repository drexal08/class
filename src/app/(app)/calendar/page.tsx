import type { Metadata } from "next";
import Link from "next/link";
import { CalendarDays } from "lucide-react";

import { EmptyState } from "@/components/shared/empty-state";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { getUserSchedule } from "@/lib/data/school";
import { getCalendarItems } from "@/lib/data/todo";
import { formatTimeRange, groupByWeekday } from "@/lib/school/schedule";
import { ASSIGNMENT_LABELS, SUBMISSION_LABELS, SUBMISSION_TONES } from "@/lib/types";
import { accentClasses, cn, isOverdue } from "@/lib/utils";

export const metadata: Metadata = { title: "Calendar" };
export const dynamic = "force-dynamic";

export default async function CalendarPage() {
  const [calendar, schedule] = await Promise.all([
    getCalendarItems(),
    getUserSchedule(),
  ]);
  const { items, viewer } = calendar;
  const isTeacher = viewer === "TEACHER";

  // Only days that actually have a lesson, so an empty week stays short.
  const week = groupByWeekday(schedule.slots).filter(
    (day) => day.slots.length > 0,
  );

  // Grouped by day rather than drawn as a month grid: a chronological list is
  // easier to scan and works on a phone, which is where students check it.
  const groups = new Map<string, typeof items>();
  for (const item of items) {
    const key = new Date(item.dueDate!).toDateString();
    const bucket = groups.get(key) ?? [];
    bucket.push(item);
    groups.set(key, bucket);
  }

  return (
    <div className="container-feed py-8">
      <h1 className="text-2xl font-semibold tracking-tight">Calendar</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        {isTeacher
          ? "Due dates for work you assign across your classes, in order."
          : "Assignment due dates across your active classes, in order."}
      </p>

      {items.length === 0 ? (
        <EmptyState
          className="mt-8"
          icon={CalendarDays}
          title="Nothing scheduled"
          description={isTeacher
            ? "Due dates for assignments you give your students will appear here."
            : "Work assigned to you with a due date will appear here."}
        />
      ) : (
        <div className="mt-8 space-y-8">
          {[...groups.entries()].map(([day, dayItems]) => (
            <section key={day}>
              <h2 className="micro-label flex items-baseline gap-2">
                {formatDayHeading(new Date(day))}
                {isOverdue(day) && (
                  <span className="text-xs font-normal text-muted-foreground">
                    past
                  </span>
                )}
              </h2>

              <Card className="mt-3 overflow-hidden">
                <ul className="divide-y divide-border">
                  {dayItems.map((item) => {
                    const status = item.submissions[0]?.status;
                    return (
                      <li key={item.id}>
                        <Link
                          href={`/course/${item.course.id}/classwork/${item.id}`}
                          className="flex items-center gap-4 px-5 py-3.5 transition-colors hover:bg-secondary/50"
                        >
                          <span
                            className={cn(
                              "h-8 w-1 shrink-0 rounded-full",
                              accentClasses(item.course.accent).rule,
                            )}
                            aria-hidden
                          />

                          <span className="w-16 shrink-0 text-xs text-muted-foreground tabular-nums">
                            {new Date(item.dueDate!).toLocaleTimeString("en-US", {
                              hour: "numeric",
                              minute: "2-digit",
                            })}
                          </span>

                          <span className="min-w-0 flex-1">
                            <span className="block truncate font-medium">
                              {item.title}
                            </span>
                            <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                              {item.course.name} · {ASSIGNMENT_LABELS[item.type]}
                            </span>
                          </span>

                          {!isTeacher && status && (
                            <Badge
                              variant="outline"
                              className={cn("shrink-0", SUBMISSION_TONES[status])}
                            >
                              {SUBMISSION_LABELS[status]}
                            </Badge>
                          )}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </Card>
            </section>
          ))}
        </div>
      )}

      {week.length > 0 && (
        <section className="mt-12">
          <h2 className="section-title">
            Weekly timetable
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Classes repeat on these days. Open a class for its stream and work.
          </p>

          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            {week.map((day) => (
              <div key={day.weekday}>
                <h3 className="text-sm font-medium text-muted-foreground">
                  {day.label}
                </h3>
                <Card className="mt-2 overflow-hidden">
                  <ul className="divide-y divide-border">
                    {day.slots.map((slot) => (
                      <li key={slot.id}>
                        <Link
                          href={`/course/${slot.courseId}`}
                          className="flex items-center gap-3 px-4 py-2.5 transition-colors hover:bg-secondary/50"
                        >
                          <span
                            className={cn(
                              "h-6 w-1 shrink-0 rounded-full",
                              accentClasses(slot.course.accent).rule,
                            )}
                            aria-hidden
                          />
                          <span className="w-32 shrink-0 text-xs text-muted-foreground tabular-nums">
                            {formatTimeRange(slot.startsAt, slot.endsAt)}
                          </span>
                          <span className="min-w-0 flex-1 truncate text-sm">
                            {slot.course.name}
                          </span>
                          {slot.room && (
                            <span className="shrink-0 text-xs text-muted-foreground">
                              {slot.room}
                            </span>
                          )}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </Card>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

function formatDayHeading(date: Date): string {
  const today = new Date();
  const tomorrow = new Date(today);
  tomorrow.setDate(today.getDate() + 1);

  if (date.toDateString() === today.toDateString()) return "Today";
  if (date.toDateString() === tomorrow.toDateString()) return "Tomorrow";

  return date.toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    ...(date.getFullYear() === today.getFullYear() ? {} : { year: "numeric" }),
  });
}
