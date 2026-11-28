import type { Metadata } from "next";
import Link from "next/link";
import { Archive, GraduationCap, TrendingUp, Clock, Award, Target, ClipboardList, MessagesSquare } from "lucide-react";

import { CourseCard } from "@/components/course/course-card";
import { CreateCourseDialog } from "@/components/course/create-course-dialog";
import { JoinCourseDialog } from "@/components/course/join-course-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { DataTable, Column } from "@/components/ui/data-table";
import { Toolbar, ToolbarGroup, ToolbarItem } from "@/components/ui/toolbar";
import { EmptyState } from "@/components/ui/empty-state";
import { StatusBadge } from "@/components/ui/status-badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { TodayStrip } from "@/components/school/today-strip";
import { getCurrentUser } from "@/lib/auth/session";
import { listUserCourses } from "@/lib/data/courses";
import {
  getStudentTermOverview,
  getTodaySchedule,
  schoolTimeZone,
} from "@/lib/data/school";
import { listAnnouncements } from "@/lib/data/stream";
import { minutesSinceMidnight } from "@/lib/school/schedule";
import { displayNameOf, cn, formatRelative, formatDueDate } from "@/lib/utils";

export const metadata: Metadata = { title: "Dashboard" };

// Reads cookies and per-user data, so it must never be prerendered.
export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  // eslint-disable-next-line react-hooks/purity
  const pageStarted = Date.now();
  // eslint-disable-next-line react-hooks/purity
  const userStarted = Date.now();
  const user = await getCurrentUser();
  // eslint-disable-next-line react-hooks/purity
  const userMs = Date.now() - userStarted;
  // eslint-disable-next-line react-hooks/purity
  const coursesStarted = Date.now();
  const courses = await listUserCourses();
  // eslint-disable-next-line react-hooks/purity
  const coursesMs = Date.now() - coursesStarted;

  // eslint-disable-next-line react-hooks/purity
  const parallelStarted = Date.now();
  const [today, overview, recentActivity] = await Promise.all([
    getTodaySchedule(),
    user?.role === "STUDENT" ? getStudentTermOverview() : Promise.resolve(null),
    user && courses.length > 0 ? listAnnouncements(courses[0].id) : Promise.resolve([]),
  ]);
  // eslint-disable-next-line react-hooks/purity
  const parallelMs = Date.now() - parallelStarted;
  // #region agent log
  // eslint-disable-next-line react-hooks/purity
  fetch('http://127.0.0.1:7828/ingest/62b85801-70a6-40cf-a67e-0e8937ac4fa4',{method:'POST',headers:{'Content-Type':'application/json','X-Debug-Session-Id':'214fb7'},body:JSON.stringify({sessionId:'214fb7',hypothesisId:'B',location:'src/app/(app)/dashboard/page.tsx',message:'dashboard data waterfall',data:{role:user?.role??null,userMs,coursesMs,parallelMs,courseCount:courses.length,todayCount:today.length,activityCount:recentActivity.length,hasOverview:Boolean(overview),totalMs:Date.now()-pageStarted},timestamp:Date.now()})}).catch(()=>{});
  // #endregion
  const minutesNow = minutesSinceMidnight(new Date(), schoolTimeZone());

  // Creating classes is a teacher thing. Administrators keep their own role
  // in the LMS, so the button follows the role and not the admin flag.
  const canCreate = user?.role === "TEACHER";
  const teaching = courses.filter((course) => course.enrollmentRole !== "STUDENT");
  const enrolled = courses.filter((course) => course.enrollmentRole === "STUDENT");

  // Calculate metrics
  const totalCourses = courses.length;
  const totalAssignments = courses.reduce((sum, c) => sum + (c._count?.assignments || 0), 0);
  const termName = overview?.term?.name;
  const termAverage = overview?.average;
  const termAttendance = overview?.attendanceRate;

  // Prepare course data for table
  const courseTableData = courses.map((course) => ({
    id: course.id,
    name: course.name,
    code: course.code,
    role: course.enrollmentRole,
    assignments: course._count?.assignments || 0,
    students: course._count?.enrollments || 0,
  }));

  const courseColumns: Column<typeof courseTableData[0]>[] = [
    {
      key: "name",
      header: "Class",
      accessor: (row) => row.name,
      render: (value, row) => (
        <Link href={`/course/${row.id}`} className="font-medium hover:underline">
          {value}
        </Link>
      ),
    },
    {
      key: "code",
      header: "Code",
      accessor: (row) => row.code,
      render: (value) => (
        <span className="font-mono text-sm text-muted-foreground">{value}</span>
      ),
    },
    {
      key: "role",
      header: "Role",
      accessor: (row) => row.role,
      render: (value) => (
        <StatusBadge status={value === "TEACHER" ? "success" : "info"} label={String(value)} />
      ),
    },
    {
      key: "assignments",
      header: "Assignments",
      accessor: (row) => row.assignments,
      render: (value) => <span className="tabular-nums">{value}</span>,
    },
    {
      key: "students",
      header: "Students",
      accessor: (row) => row.students,
      render: (value) => <span className="tabular-nums">{value}</span>,
    },
    {
      key: "actions",
      header: "",
      accessor: (row) => row.id,
      render: (value) => (
        <Link href={`/course/${value}`} className="text-sm text-primary hover:underline">
          Open
        </Link>
      ),
    },
  ];

  return (
    <div className="container-page py-6">
      {/* Header with Toolbar */}
      <Toolbar className="mb-8">
        <ToolbarGroup>
          <ToolbarItem>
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
          </ToolbarItem>
        </ToolbarGroup>
        <ToolbarGroup>
          <ToolbarItem>
            <Button asChild variant="ghost" size="sm">
              <Link href="/archived">
                <Archive className="mr-2 h-4 w-4" />
                Archived
              </Link>
            </Button>
          </ToolbarItem>
          <ToolbarItem>
            <JoinCourseDialog
              trigger={
                <Button variant="outline" size="sm">
                  <Target className="mr-2 h-4 w-4" />
                  Join Class
                </Button>
              }
            />
          </ToolbarItem>
          {canCreate && (
            <ToolbarItem>
              <CreateCourseDialog
                trigger={
                  <Button size="sm">
                    <GraduationCap className="mr-2 h-4 w-4" />
                    Create Class
                  </Button>
                }
              />
            </ToolbarItem>
          )}
        </ToolbarGroup>
      </Toolbar>

      {/* Metrics Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 mb-8">
        <MetricCard
          title="Active Classes"
          value={totalCourses}
          icon={<GraduationCap className="h-5 w-5" />}
          trend={totalCourses > 0 ? "+1 this term" : null}
          status="info"
        />
        <MetricCard
          title="Total Assignments"
          value={totalAssignments}
          icon={<ClipboardList className="h-5 w-5" />}
          trend={totalAssignments > 0 ? "All courses" : null}
          status="info"
        />
        <MetricCard
          title="Upcoming Deadlines"
          value={courses.reduce((sum, c) => sum + (c._count?.assignments || 0), 0)}
          icon={<Clock className="h-5 w-5" />}
          trend="This week"
          status="warning"
        />
        <MetricCard
          title={termName || "Term Progress"}
          value={termAverage !== null && termAverage !== undefined ? `${termAverage}%` : "—"}
          icon={<TrendingUp className="h-5 w-5" />}
          trend={termAttendance !== null && termAttendance !== undefined ? `${termAttendance}% attendance` : null}
          status="success"
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
        {/* Main Content */}
        <div className="space-y-6 min-w-0">
          {/* Today&apos;s Schedule */}
          <section>
            <Toolbar className="mb-3">
              <ToolbarGroup>
                <ToolbarItem>
                  <h2 className="text-lg font-semibold tracking-tight flex items-center gap-2">
                    <Clock className="h-5 w-5 text-muted-foreground" />
                    Today&apos;s Schedule
                  </h2>
                </ToolbarItem>
              </ToolbarGroup>
              <ToolbarGroup>
                <ToolbarItem>
                  <Button asChild variant="ghost" size="sm">
                    <Link href="/calendar">View Calendar</Link>
                  </Button>
                </ToolbarItem>
              </ToolbarGroup>
            </Toolbar>
            <div className="rounded-lg border border-border bg-card overflow-hidden">
              <TodayStrip slots={today} minutesNow={minutesNow} />
            </div>
          </section>

          {/* Recent Activity Feed */}
          {recentActivity.length > 0 && (
            <section>
              <Toolbar className="mb-3">
                <ToolbarGroup>
                  <ToolbarItem>
                    <h2 className="text-lg font-semibold tracking-tight flex items-center gap-2">
                      <MessagesSquare className="h-5 w-5 text-muted-foreground" />
                      Recent Activity
                    </h2>
                  </ToolbarItem>
                </ToolbarGroup>
                <ToolbarGroup>
                  <ToolbarItem>
                    <Button asChild variant="ghost" size="sm">
                      <Link href="/todo">View All</Link>
                    </Button>
                  </ToolbarItem>
                </ToolbarGroup>
              </Toolbar>
              <div className="space-y-3">
                {recentActivity.slice(0, 5).map((post) => (
                  <ActivityCard key={post.id} post={post} />
                ))}
              </div>
            </section>
          )}

          {/* Courses Table */}
          {courses.length === 0 ? (
            <EmptyState
              className="mt-10"
              icon={<GraduationCap className="h-8 w-8" />}
              title="No classes yet"
              description={
                canCreate
                  ? "Create your first class, or join one with a code from another teacher."
                  : "Ask your teacher for the seven-character class code, then join to see your work."
              }
              action={
                <div className="flex items-center gap-2">
                  <JoinCourseDialog
                    trigger={
                      <Button variant="outline">
                        <Target className="mr-2 h-4 w-4" />
                        Join Class
                      </Button>
                    }
                  />
                  {canCreate && (
                    <CreateCourseDialog
                      trigger={
                        <Button>
                          <GraduationCap className="mr-2 h-4 w-4" />
                          Create Class
                        </Button>
                      }
                    />
                  )}
                </div>
              }
            />
          ) : (
            <DataTable
              data={courseTableData}
              columns={courseColumns}
              keyAccessor={(row) => row.id}
              className="w-full"
            />
          )}
        </div>

        {/* Sidebar */}
        <aside className="space-y-6">
          {/* Upcoming Deadlines */}
          <UpcomingDeadlinesSidebar courses={courses} />

          {/* Student Progress Overview */}
          {overview?.term && (
            <StudentProgressCard overview={overview} />
          )}

          {/* Quick Actions */}
          <QuickActionsCard canCreate={canCreate} />
        </aside>
      </div>
    </div>
  );
}

function MetricCard({
  title,
  value,
  icon: Icon,
  trend,
  status,
}: {
  title: string;
  value: string | number;
  icon: React.ReactNode;
  trend?: string | null;
  status: "primary" | "success" | "warning" | "info";
}) {
  const statusColors = {
    primary: "bg-primary/10 text-primary",
    success: "bg-success/10 text-success",
    warning: "bg-warning/10 text-warning",
    info: "bg-info/10 text-info",
  };

  return (
    <Card className="p-5 transition-shadow hover:shadow-md">
      <div className="flex items-start justify-between">
        <div>
          <p className="text-sm text-muted-foreground">{title}</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p>
          {trend && <p className="mt-1 text-xs text-muted-foreground">{trend}</p>}
        </div>
        <div className={cn("rounded-lg p-2", statusColors[status])}>
          {Icon}
        </div>
      </div>
    </Card>
  );
}

function ActivityCard({ post }: { post: { id: string; content: string; createdAt: Date; author: { displayName: string | null; email: string } } }) {
  return (
    <Card className="p-4 transition-shadow hover:shadow-sm">
      <div className="flex items-start gap-3">
        <Avatar className="size-8">
          <AvatarImage src={post.author.email ? `https://api.dicebear.com/7.x/initials/svg?seed=${post.author.email}` : undefined} />
          <AvatarFallback>
            {post.author.displayName?.[0]?.toUpperCase() || post.author.email?.[0]?.toUpperCase() || "?"}
          </AvatarFallback>
        </Avatar>
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-medium truncate">{post.content.slice(0, 60)}...</h3>
            <span className="text-xs text-muted-foreground shrink-0">
              {formatRelative(post.createdAt)}
            </span>
          </div>
          <p className="mt-1 text-sm text-muted-foreground line-clamp-2">{post.content}</p>
          <p className="mt-2 text-xs text-muted-foreground">
            Posted by {displayNameOf(post.author)}
          </p>
        </div>
      </div>
    </Card>
  );
}

function UpcomingDeadlinesSidebar({ courses }: { courses: Awaited<ReturnType<typeof listUserCourses>> }) {
  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <CardTitle className="flex items-center gap-2">
            <Clock className="h-5 w-5" />
            Upcoming
          </CardTitle>
          <Button asChild variant="ghost" size="sm">
            <Link href="/todo">All</Link>
          </Button>
        </div>
      </CardHeader>
      <CardContent className="pt-0">
        <div className="text-center py-6">
          <Clock className="mx-auto h-8 w-8 text-muted-foreground" />
          <p className="mt-2 text-sm text-muted-foreground">No upcoming work</p>
          <p className="mt-1 text-xs text-muted-foreground">Assignments with due dates will appear here</p>
        </div>
      </CardContent>
    </Card>
  );
}

function StudentProgressCard({ overview }: { overview: { term: { name: string; id: string }; average: number | null; attendanceRate: number | null } }) {
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2">
          <Target className="h-5 w-5" />
          {overview.term.name} Progress
        </CardTitle>
      </CardHeader>
      <CardContent className="pt-0 space-y-4">
        {/* Overall Progress */}
        <div>
          <div className="flex items-center justify-between text-sm">
            <span className="text-muted-foreground">Term Average</span>
            <span className="font-semibold tabular-nums">
              {overview.average === null ? "—" : `${overview.average}%`}
            </span>
          </div>
          <Progress
            value={overview.average ?? 0}
            className="mt-2 h-2"
            max={100}
          />
        </div>

        <Separator />

        {/* Attendance */}
        <div>
          <div className="flex items-center justify-between text-sm">
            <span className="text-muted-foreground">Attendance</span>
            <span className="font-semibold tabular-nums">
              {overview.attendanceRate === null ? "—" : `${overview.attendanceRate}%`}
            </span>
          </div>
          <Progress
            value={overview.attendanceRate ?? 0}
            className="mt-2 h-2"
            max={100}
          />
        </div>

        <div className="pt-2">
          <Button asChild variant="outline" className="w-full" size="sm">
            <Link href={`/reports/${overview.term.id}`}>
              <Award className="mr-2 h-4 w-4" />
              View Report Card
            </Link>
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

function QuickActionsCard({ canCreate }: { canCreate: boolean }) {
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2">
          <Target className="h-5 w-5" />
          Quick Actions
        </CardTitle>
      </CardHeader>
      <CardContent className="pt-0 space-y-2">
        {canCreate && (
          <CreateCourseDialog
            trigger={
              <Button variant="outline" className="w-full justify-start gap-3">
                <GraduationCap className="h-4 w-4" />
                Create Class
              </Button>
            }
          />
        )}
        <JoinCourseDialog
          trigger={
            <Button variant="outline" className="w-full justify-start gap-3">
              <Target className="h-4 w-4" />
              Join Class
            </Button>
          }
        />
        <Button asChild variant="outline" className="w-full justify-start gap-3">
          <Link href="/calendar">
            <Clock className="h-4 w-4" />
            View Calendar
          </Link>
        </Button>
        <Button asChild variant="outline" className="w-full justify-start gap-3">
          <Link href="/grades">
            <Award className="h-4 w-4" />
            Check Grades
          </Link>
        </Button>
      </CardContent>
    </Card>
  );
}

function greeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}