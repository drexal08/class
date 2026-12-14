import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Archive, GraduationCap, School, ArrowRight } from "lucide-react";

import { CourseRow } from "@/components/course/course-row";
import { CreateCourseDialog } from "@/components/course/create-course-dialog";
import { JoinCourseDialog } from "@/components/course/join-course-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { TodayStrip } from "@/components/school/today-strip";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { getCurrentUser } from "@/lib/auth/session";
import { listUserCourses } from "@/lib/data/courses";
import { getSchoolPanel, type SchoolPanel } from "@/lib/data/school-admin";
import {
  getScheduleOverview,
  getStudentTermOverview,
  schoolTimeZone,
} from "@/lib/data/school";
import {
  getStudentDashboardQueue,
  getStudentWorkByCourse,
  getTeacherDashboardQueue,
} from "@/lib/data/todo";
import {
  describeNextClass,
  formatTimeRange,
  minutesSinceMidnight,
} from "@/lib/school/schedule";
import { cn, displayNameOf, formatDueCountdown } from "@/lib/utils";

export const metadata: Metadata = { title: "Classes" };

// Reads cookies and per-user data, so it must never be prerendered.
export const dynamic = "force-dynamic";

type TodoItem = {
  id: string;
  title: string;
  dueDate: Date | null;
  course: { id: string; name: string; accent: string };
};

export default async function DashboardPage() {
  const user = await getCurrentUser();

  // The platform superuser is not a teacher and not a student. Their account
  // has no classes, so the platform console is where they belong.
  if (user?.platformRole === "SUPERUSER") redirect("/platform");

  const courses = await listUserCourses();
  const enrolledCourseIds = courses
    .filter((course) => course.enrollmentRole === "STUDENT")
    .map((course) => course.id);

  const [schedule, overview, school, studentQueue, teacherQueue, workByCourse] =
    await Promise.all([
      // Today's lessons and the next class come from one timetable read.
      getScheduleOverview(),
      user?.role === "STUDENT" ? getStudentTermOverview() : Promise.resolve(null),
      user?.role === "TEACHER" ? getSchoolPanel() : Promise.resolve(null),
      user?.role === "STUDENT" ? getStudentDashboardQueue() : Promise.resolve(null),
      user?.role === "TEACHER" ? getTeacherDashboardQueue() : Promise.resolve(null),
      // Only the classes a student is enrolled in carry their own work
      // count, so the query is scoped to those.
      user?.role === "STUDENT"
        ? getStudentWorkByCourse(enrolledCourseIds)
        : Promise.resolve(new Map()),
    ]);
  const today = schedule.today;
  const next = schedule.next;
  const minutesNow = minutesSinceMidnight(new Date(), schoolTimeZone());

  const todoMissing: TodoItem[] = studentQueue?.missing ?? [];
  const todoAssigned: TodoItem[] = studentQueue?.assigned ?? [];
  // Creating classes is a teacher thing. Administrators keep their own role
  // in the LMS, so the button follows the role and not the admin flag.
  const canCreate = user?.role === "TEACHER";
  const teaching = courses.filter((course) => course.enrollmentRole !== "STUDENT");
  const enrolled = courses.filter((course) => course.enrollmentRole === "STUDENT");

  return (
    <div className="container-page py-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            {greeting()}, {displayNameOf(user ?? {}).split(" ")[0]}
          </h1>
          {courses.length === 0 ? (
            <p className="mt-1 text-xs text-muted-foreground">
              You are not in any classes yet.
            </p>
          ) : null}
        </div>

        <div className="flex items-center gap-2">
          <Button asChild variant="ghost" size="sm">
            <Link href="/archived">
              <Archive />
              Archived
            </Link>
          </Button>
          <JoinCourseDialog />
          {canCreate && <CreateCourseDialog />}
        </div>
      </div>

      {/*
        The main task comes first and spans the width, because it is the one
        thing the person came to do. Everything else is a second step.
      */}
      <div className="mt-8">
        {user?.role === "TEACHER" ? (
          <>
            <NextClassPanel next={next} />
            <TeacherReviewPanel items={teacherQueue ?? []} />
          </>
        ) : (
          <StudentWorkPanel
            missing={todoMissing}
            assigned={todoAssigned}
            missingCount={studentQueue?.missingCount ?? 0}
            assignedCount={studentQueue?.assignedCount ?? 0}
          />
        )}
      </div>

      {/*
        Context, not tasks. The work and the review queue above are what the
        person came for; this is the surroundings — today's lessons, the
        school, the term's numbers. It is one quiet column, not a grid of
        panels, so nothing here competes with the task above it.
      */}
      <div className="mt-8 space-y-6">
        {today.length > 0 ? (
          <section>
            <h2 className="micro-label">Today</h2>
            <div className="mt-2">
              <TodayStrip slots={today} minutesNow={minutesNow} />
            </div>
          </section>
        ) : null}

        {school ? <SchoolPanelCard panel={school} /> : null}

        {/*
          The term's marks and attendance live on their own pages, where they
          can be read in full. Here they are one line of context. With
          nothing recorded there is no line worth drawing, so the term does
          not appear at all — a heading with nothing under it is worse than
          no heading.
        */}
        {overview?.term &&
        (overview.average !== null || overview.attendanceRate !== null) ? (
          <section>
            <h2 className="micro-label">
              {overview.term.name}
            </h2>
            <p className="mt-2 text-sm text-muted-foreground">
              {overview.average !== null ? (
                <>
                  Average{" "}
                  <span className="font-semibold tabular-nums text-foreground">
                    {overview.average}%
                  </span>
                </>
              ) : null}
              {overview.average !== null && overview.attendanceRate !== null
                ? " · "
                : null}
              {overview.attendanceRate !== null ? (
                <>
                  Attendance{" "}
                  <span className="font-semibold tabular-nums text-foreground">
                    {overview.attendanceRate}%
                  </span>
                </>
              ) : null}
            </p>
          </section>
        ) : null}
      </div>

      {courses.length === 0 ? (
        <EmptyState
          className="mt-10"
          icon={GraduationCap}
          title="No classes yet"
          description={
            canCreate
              ? "Create your first class, or join one with a code from another teacher."
              : "Ask your teacher for the seven-character class code, then join to see your work."
          }
          action={
            <div className="flex items-center gap-2">
              <JoinCourseDialog />
              {canCreate && <CreateCourseDialog />}
            </div>
          }
        />
      ) : (
        <div className="mt-8 space-y-10">
          {teaching.length > 0 && (
            <CourseSection
              title="Teaching"
              courses={teaching}
              viewerIsTeacher
            />
          )}
          {enrolled.length > 0 && (
            <CourseSection
              title="Enrolled"
              courses={enrolled}
              viewerIsTeacher={false}
              workByCourse={workByCourse}
            />
          )}
        </div>
      )}
    </div>
  );
}

/**
 * The student's next task.
 *
 * This is the first thing on the page, so it says what is waiting and links
 * straight into it. The count is the real total, not the number of rows on
 * screen, so "12 missing" means twelve.
 */
function StudentWorkPanel({
  missing,
  assigned,
  missingCount,
  assignedCount,
}: {
  missing: TodoItem[];
  assigned: TodoItem[];
  missingCount: number;
  assignedCount: number;
}) {
  const items = [...missing, ...assigned].slice(0, 4);
  const missingIds = new Set(missing.map((item) => item.id));
  const total = missingCount + assignedCount;

  return (
    <section aria-labelledby="student-work-heading">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="student-work-heading" className="text-lg font-semibold tracking-tight">
            {total > 0 ? "Your work to do" : "Your work"}
          </h2>
          <p className="mt-1 text-xs text-muted-foreground">
            {missingCount > 0 && assignedCount > 0
              ? `${missingCount} missing · ${assignedCount} still to do`
              : missingCount > 0
                ? `${missingCount} missing`
                : assignedCount > 0
                  ? `${assignedCount} still to do`
                  : "Nothing is waiting for you — new work will appear here."}
          </p>
        </div>
        <Button asChild variant="ghost" size="sm">
          <Link href="/todo">
            All work
            <ArrowRight aria-hidden />
          </Link>
        </Button>
      </div>
      {/*
        With nothing to do there is no list, so there is no panel. The
        heading says the state; a bordered box repeating it says it twice.
      */}
      {items.length > 0 ? (
        <Card className="mt-3 overflow-hidden">
          <ul className="divide-y divide-border">
            {items.map((item) => {
              const isMissing = missingIds.has(item.id);
              return (
                <li key={item.id}>
                  <Link
                    href={`/course/${item.course.id}/classwork/${item.id}`}
                    className="flex items-center justify-between gap-3 px-5 py-3 transition-colors hover:bg-secondary/50"
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium">
                        {item.title}
                      </span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {item.course.name}
                      </span>
                    </span>
                    <Badge variant={isMissing ? "danger" : "outline"} className="shrink-0">
                      {isMissing
                        ? formatDueCountdown(item.dueDate)
                        : item.dueDate
                          ? formatDueCountdown(item.dueDate)
                          : "No due date"}
                    </Badge>
                  </Link>
                </li>
              );
            })}
          </ul>
          {total > items.length ? (
            <p className="border-t border-border px-5 py-3 text-xs text-muted-foreground">
              {total - items.length} more on the to-do list.
            </p>
          ) : null}
        </Card>
      ) : null}
    </section>
  );
}

/**
 * Where the person has to be, and when.
 *
 * A teacher opens the app to find out what to do next, and the first answer
 * is usually "be in this room". The panel sits above everything else so the
 * answer is the first thing read, and it says the time in the school's
 * timezone rather than the browser's.
 *
 * When there is nothing on the timetable there is no "next class", so the
 * heading is not drawn. A heading with nothing under it is worse than no
 * heading: it takes the most valuable spot on the page and says nothing.
 */
function NextClassPanel({
  next,
}: {
  next: Awaited<ReturnType<typeof getScheduleOverview>>["next"];
}) {
  if (!next) {
    return null;
  }

  const { slot } = next;
  const when = describeNextClass(next.inDays, next.inMinutes, next.weekday);

  return (
    <section aria-labelledby="next-class-heading" className="mb-8">
      <h2 id="next-class-heading" className="micro-label">
        Next class
      </h2>
      <Card className="mt-3 overflow-hidden">
        <Link
          href={`/course/${slot.courseId}`}
          className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 transition-colors hover:bg-secondary/50"
        >
          <span className="min-w-0">
            <span className="block truncate text-base font-semibold tracking-tight">
              {slot.course.name}
            </span>
            <span className="mt-1 block text-xs text-muted-foreground">
              {formatTimeRange(slot.startsAt, slot.endsAt)}
              {slot.room ? ` · ${slot.room}` : ""}
            </span>
          </span>
          <Badge variant="info" className="shrink-0">
            {when}
          </Badge>
        </Link>
      </Card>
    </section>
  );
}

/**
 * The teacher's next task.
 *
 * The review queue is what a teacher opens the app for, so it leads the page
 * the same way the student's work does.
 */
function TeacherReviewPanel({
  items,
}: {
  items: Awaited<ReturnType<typeof getTeacherDashboardQueue>>;
}) {
  const waiting = items.reduce((total, item) => total + item.turnedIn, 0);

  return (
    <section aria-labelledby="teacher-review-heading">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="teacher-review-heading" className="text-lg font-semibold tracking-tight">
            {waiting > 0 ? "Work waiting for you" : "Nothing to review"}
          </h2>
          <p className="mt-1 text-xs text-muted-foreground">
            {waiting > 0
              ? `${waiting} ${waiting === 1 ? "submission" : "submissions"} to mark.`
              : "Turned-in student work will appear here."}
          </p>
        </div>
        <Button asChild variant="ghost" size="sm">
          <Link href="/todo">
            Review queue
            <ArrowRight aria-hidden />
          </Link>
        </Button>
      </div>
      {/* With nothing to mark there is no queue, so there is no panel. */}
      {items.length > 0 ? (
        <Card className="mt-3 overflow-hidden">
          <ul className="divide-y divide-border">
            {items.map((item) => (
              <li key={item.id}>
                <Link
                  href={`/course/${item.course.id}/classwork/${item.id}/grade`}
                  className="flex items-center justify-between gap-3 px-5 py-3 transition-colors hover:bg-secondary/50"
                >
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium">
                      {item.title}
                    </span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {item.course.name}
                      {item.dueDate ? ` · ${formatDueCountdown(item.dueDate)}` : ""}
                    </span>
                  </span>
                  <Badge variant="info" className="shrink-0">
                    {item.turnedIn} to grade
                  </Badge>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
    </section>
  );
}

/**
 * The school panel.
 *
 * A school admin gets their own tools here; a teacher who has asked to join a
 * school is told the request is waiting; a teacher with no school at all is
 * pointed at the school code. Teachers who already belong to a school see
 * nothing — they are just teachers.
 */
function SchoolPanelCard({ panel }: { panel: SchoolPanel }) {
  if (panel.kind === "member") return null;

  if (panel.kind === "none") {
    return (
      <SchoolPanel
        title="Join your school"
        description="Teachers join a school with the school code from its admin. Once they approve you, your classes and cohorts show up here."
        action={
          <Button asChild size="sm">
            <Link href="/join-school">
              Enter school code
              <ArrowRight aria-hidden />
            </Link>
          </Button>
        }
      />
    );
  }

  if (panel.kind === "pending") {
    return (
      <SchoolPanel
        tone="warning"
        title="Waiting for approval"
        description={`Your request to join ${panel.name} has been sent. A school admin approves it from the Teachers tab.`}
      />
    );
  }

  return (
    <SchoolPanel
      title={panel.name}
      description={[
        `${panel.teachers} ${panel.teachers === 1 ? "teacher" : "teachers"}`,
        `${panel.cohorts} ${panel.cohorts === 1 ? "cohort" : "cohorts"}`,
        `${panel.students} ${panel.students === 1 ? "student" : "students"}`,
      ].join(" • ")}
      action={
        <div className="mt-4 flex flex-wrap gap-2">
          <Button asChild size="sm">
            <Link href={panel.href}>
              School console
              <ArrowRight aria-hidden />
            </Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link href={`${panel.href}&tab=imports`}>Import roster</Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link href={`${panel.href}&tab=terms`}>Terms</Link>
          </Button>
        </div>
      }
    />
  );
}

/** The frame every school panel shares. */
function SchoolPanel({
  title,
  description,
  action,
  tone = "default",
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
  tone?: "default" | "warning";
}) {
  return (
    <section>
      <h2 className="micro-label">Your school</h2>
      <Card className="mt-3 p-5">
        <div className="flex items-start gap-3">
          <span
            className={cn(
              "rounded-md p-2",
              tone === "warning"
                ? "bg-warning-muted text-warning"
                : "bg-secondary text-muted-foreground",
            )}
          >
            <School className="size-5" strokeWidth={1.75} aria-hidden />
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-medium">{title}</p>
            <p className="text-xs text-muted-foreground">{description}</p>
          </div>
        </div>
        {action}
      </Card>
    </section>
  );
}

/**
 * The classes the person is in.
 *
 * A class list is a list, so it is written as rows and scanned down a
 * column. A student's row carries the work waiting in that class, so the
 * list answers "where is my work?" instead of "how many people are in the
 * room?". A teacher's row keeps the class code, because that is what they
 * need, and drops their own name, because they already know it.
 */
function CourseSection({
  title,
  courses,
  workByCourse,
  viewerIsTeacher,
}: {
  title: string;
  courses: Awaited<ReturnType<typeof listUserCourses>>;
  workByCourse?: Map<string, { todo: number; missing: number }>;
  viewerIsTeacher: boolean;
}) {
  return (
    <section>
      <h2 className="micro-label">{title}</h2>
      <ul className="mt-2">
        {courses.map((course) => {
          const work = workByCourse?.get(course.id);
          return (
            <CourseRow
              key={course.id}
              course={course}
              role={course.enrollmentRole}
              viewerIsTeacher={viewerIsTeacher}
              work={
                work
                  ? { todo: work.todo, missing: work.missing, done: 0 }
                  : undefined
              }
            />
          );
        })}
      </ul>
    </section>
  );
}

function greeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}
