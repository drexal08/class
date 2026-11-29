import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Archive, GraduationCap, School, ArrowRight } from "lucide-react";

import { CourseCard } from "@/components/course/course-card";
import { CreateCourseDialog } from "@/components/course/create-course-dialog";
import { JoinCourseDialog } from "@/components/course/join-course-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { TodayStrip } from "@/components/school/today-strip";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { getCurrentUser } from "@/lib/auth/session";
import { listUserCourses } from "@/lib/data/courses";
import { getSchoolPanel, type SchoolPanel } from "@/lib/data/school-admin";
import {
  getStudentTermOverview,
  getTodaySchedule,
  schoolTimeZone,
} from "@/lib/data/school";
import { minutesSinceMidnight } from "@/lib/school/schedule";
import { cn, displayNameOf } from "@/lib/utils";

export const metadata: Metadata = { title: "Classes" };

// Reads cookies and per-user data, so it must never be prerendered.
export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const user = await getCurrentUser();

  // The platform superuser is not a teacher and not a student. Their account
  // has no classes, so the platform console is where they belong.
  if (user?.platformRole === "SUPERUSER") redirect("/platform");

  const courses = await listUserCourses();

  const [today, overview, school] = await Promise.all([
    getTodaySchedule(),
    user?.role === "STUDENT" ? getStudentTermOverview() : Promise.resolve(null),
    user?.role === "TEACHER" ? getSchoolPanel() : Promise.resolve(null),
  ]);
  const minutesNow = minutesSinceMidnight(new Date(), schoolTimeZone());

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
          <p className="mt-1 text-sm text-muted-foreground">
            {courses.length === 0
              ? "You are not in any classes yet."
              : `${courses.length} active ${courses.length === 1 ? "class" : "classes"}`}
          </p>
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

      <div className="mt-8 grid gap-6 lg:grid-cols-2">
        <section>
          <h2 className="text-lg font-semibold tracking-tight">Today</h2>
          <div className="mt-3">
            <TodayStrip slots={today} minutesNow={minutesNow} />
          </div>
        </section>

        {school && <SchoolPanelCard panel={school} />}

        {overview?.term && (
          <section>
            <h2 className="text-lg font-semibold tracking-tight">
              {overview.term.name}
            </h2>
            <Card className="mt-3 p-5">
              <dl className="grid grid-cols-2 gap-4">
                <div>
                  <dt className="text-sm text-muted-foreground">Term average</dt>
                  <dd className="mt-1 text-2xl font-semibold tabular-nums">
                    {overview.average === null ? "—" : `${overview.average}%`}
                  </dd>
                </div>
                <div>
                  <dt className="text-sm text-muted-foreground">Attendance</dt>
                  <dd className="mt-1 text-2xl font-semibold tabular-nums">
                    {overview.attendanceRate === null
                      ? "—"
                      : `${overview.attendanceRate}%`}
                  </dd>
                </div>
              </dl>

              <div className="mt-4 flex flex-wrap gap-2">
                <Button asChild variant="outline" size="sm">
                  <Link href="/grades">All grades</Link>
                </Button>
                <Button asChild variant="ghost" size="sm">
                  <Link href={`/reports/${overview.term.id}`}>
                    Report card
                  </Link>
                </Button>
              </div>
            </Card>
          </section>
        )}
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
            <CourseSection title="Teaching" courses={teaching} />
          )}
          {enrolled.length > 0 && (
            <CourseSection title="Enrolled" courses={enrolled} />
          )}
        </div>
      )}
    </div>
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
      description={`${panel.teachers} teachers • ${panel.cohorts} cohorts • ${panel.students} students`}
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
      <h2 className="text-lg font-semibold tracking-tight">Your school</h2>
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
            <p className="truncate font-medium">{title}</p>
            <p className="text-sm text-muted-foreground">{description}</p>
          </div>
        </div>
        {action}
      </Card>
    </section>
  );
}

function CourseSection({
  title,
  courses,
}: {
  title: string;
  courses: Awaited<ReturnType<typeof listUserCourses>>;
}) {
  return (
    <section>
      <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
      <ul className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {courses.map((course) => (
          <li key={course.id}>
            <CourseCard course={course} role={course.enrollmentRole} />
          </li>
        ))}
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
