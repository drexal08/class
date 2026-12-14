import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { SignOutButton } from "@/components/shared/sign-out-button";
import { SchoolAdminLayout } from "@/components/school/school-admin-layout";
import { JoinSchoolPrompt } from "@/components/school/join-school-prompt";
import { getCurrentUser } from "@/lib/auth/session";
import {
  getSchoolAdminOverview,
  listSchoolDisputes,
  listSchoolTerms,
  listTeacherSchools,
} from "@/lib/data/school-admin";
import {
  getReportCardSettings,
  listReportStudents,
} from "@/lib/data/report-card";
import { currentImportReadiness } from "@/lib/sdms/import-readiness";
import { displayNameOf } from "@/lib/utils";

export const metadata: Metadata = { title: "School admin" };
export const dynamic = "force-dynamic";

interface TeacherSchool {
  role: string;
  school: {
    id: string;
    name: string;
    isLegacy: boolean;
  };
}

export default async function SchoolAdminPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await getCurrentUser();
  if (!user) notFound();

  // The superuser runs the platform console, not a school one.
  if (user.platformRole === "SUPERUSER") redirect("/platform");

  // The whole query is kept, not only the school: a link that points at one
  // part of the console (`?tab=terms`) has to survive the redirect to the
  // only school the person belongs to, or the tab it named is silently lost.
  const params = await searchParams;
  const schoolId = typeof params.school === "string" ? params.school : undefined;
  const teacherSchools = (await listTeacherSchools()) as TeacherSchool[];

  // No membership at all. This is also what a teacher sees when they are
  // signed in with the wrong account, so the page says who is signed in and
  // offers the way back to the sign-in page.
  if (teacherSchools.length === 0) {
    return <NoSchoolMembership user={user} />;
  }

  // If no school selected and user has exactly one, redirect to it
  if (!schoolId && teacherSchools.length === 1) {
    const next = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
      if (typeof value === "string") next.set(key, value);
    }
    next.set("school", teacherSchools[0].school.id);
    redirect(`/admin?${next.toString()}`);
  }

  // If schoolId provided, verify membership
  if (schoolId) {
    const membership = teacherSchools.find((s) => s.school.id === schoolId);
    if (!membership) notFound();

    // A teacher who is not an admin still belongs to the school. They may
    // open its cohorts; they may not run the console.
    if (membership.role !== "ADMIN") {
      return (
        <NotAnAdmin
          user={user}
          schoolName={membership.school.name}
        />
      );
    }

    const overview = await getSchoolAdminOverview(schoolId);
    if (!overview) notFound();

    const [readiness, terms, disputes, reportSettings, reportStudents] =
      await Promise.all([
        currentImportReadiness(),
        listSchoolTerms(schoolId),
        listSchoolDisputes(schoolId),
        getReportCardSettings(schoolId),
        listReportStudents(schoolId),
      ]);

    return (
      <SchoolAdminLayout
        school={{
          id: overview.id,
          name: overview.name,
          slug: overview.slug,
          isLegacy: overview.isLegacy,
          disabledAt: overview.disabledAt,
          joinCodes: overview.joinCodes,
          requiresApproval: overview.requiresApproval,
        }}
        cohorts={overview.cohorts}
        members={overview.members}
        importReadiness={readiness}
        terms={terms}
        disputes={disputes}
        reportSettings={reportSettings}
        reportStudents={reportStudents}
        combinations={overview.combinations}
        courseSubjects={overview.courseSubjects}
      />
    );
  }

  // Multiple schools - show selector
  return (
    <div className="container-page py-8">
      <h1 className="text-2xl font-semibold tracking-tight">School console</h1>
      <p className="mt-1 text-sm text-muted-foreground">Select a school to administer</p>
      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {teacherSchools.map(({ school, role }) => (
          <Link
            key={school.id}
            href={`/admin?school=${school.id}`}
            className="block rounded-lg border border-border p-5 transition-colors hover:border-accent hover:bg-secondary/50"
          >
            <h3 className="font-semibold">{school.name}</h3>
            <p className="mt-1 text-sm text-muted-foreground">Your role: {role}</p>
          </Link>
        ))}
      </div>
    </div>
  );
}

/**
 * The page shown when the person is not in a school.
 *
 * The account that is signed in is named on the page: the usual way to end up
 * here is to have signed in as a student to test something, and the console
 * then looks like it has taken the access away.
 */
function NoSchoolMembership({
  user,
}: {
  user: { displayName: string | null; email: string; role: string };
}) {
  const isStudent = user.role === "STUDENT";

  return (
    <div className="container-page py-8">
      <p className="micro-label">
        Signed in as {displayNameOf(user)} · {user.email}
      </p>
      <h1 className="mt-2 text-2xl font-semibold tracking-tight">School console</h1>
      {isStudent ? (
        <>
          <p className="mt-1 text-sm text-muted-foreground">
            This is a student account. The school console belongs to teachers,
            and students see their own classes, grades and attendance instead.
          </p>
          <div className="mt-6 flex flex-wrap gap-2">
            <SignOutButton label="Sign in as a teacher" />
          </div>
        </>
      ) : (
        <>
          <p className="mt-1 text-sm text-muted-foreground">
            You are not a member of any school yet.
          </p>
          <div className="mt-6 flex flex-wrap items-start gap-3">
            <JoinSchoolPrompt />
            <SignOutButton label="Sign in as someone else" variant="ghost" />
          </div>
        </>
      )}
    </div>
  );
}

/** The page shown to a teacher who is not an admin of their school. */
function NotAnAdmin({
  user,
  schoolName,
}: {
  user: { displayName: string | null; email: string; role: string };
  schoolName: string;
}) {
  return (
    <div className="container-page py-8">
      <p className="micro-label">
        Signed in as {displayNameOf(user)} · {user.email}
      </p>
      <h1 className="mt-2 text-2xl font-semibold tracking-tight">{schoolName}</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        You are a teacher in this school. The console — teachers, cohorts,
        imports and terms — is run by the school admin, so it is not open to
        you yet. Your classes are on the dashboard.
      </p>
      <div className="mt-6 flex flex-wrap gap-2">
        <Link
          href="/dashboard"
          className="text-sm underline-offset-4 hover:underline"
        >
          Go to your classes
        </Link>
        <SignOutButton label="Sign in as someone else" variant="ghost" />
      </div>
    </div>
  );
}
