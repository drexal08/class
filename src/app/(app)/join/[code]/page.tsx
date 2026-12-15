import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { SearchX } from "lucide-react";

import { JoinConfirm } from "@/components/course/join-confirm";
import { JoinCohortForm } from "@/components/course/join-cohort-form";
import { EmptyState } from "@/components/shared/empty-state";
import { UserAvatar } from "@/components/shared/user-avatar";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { getJoinTargetByCode } from "@/lib/data/courses";
import { accentClasses, cn, displayNameOf } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Join a class",
  robots: { index: false, follow: false },
};
export const dynamic = "force-dynamic";

export default async function JoinPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = await params;
  const target = await getJoinTargetByCode(code);

  if (!target) {
    return (
      <div className="container-feed py-16">
        <EmptyState
          as="h1"
          icon={SearchX}
          title="No cohort or class with that code"
          description="Check the code with your school or teacher and try again."
          action={
            <Button asChild variant="outline">
              <Link href="/dashboard">Back to classes</Link>
            </Button>
          }
        />
      </div>
    );
  }

  if (target.kind === "cohort") {
    return (
      <div className="container-feed py-16">
        <Card className="p-8">
          <p className="text-sm text-muted-foreground">
            {target.currentStreamLabel
              ? "You are in this cohort"
              : "Join this cohort"}
          </p>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight">
            {/*
              A cohort is usually named after its grade, so printing both
              says "S4 · S4". The grade is only worth showing when the label
              says something else.
            */}
            {target.label === target.grade
              ? target.label
              : `${target.grade} · ${target.label}`}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Academic year {target.academicYear}/{target.academicYear + 1}
          </p>
          <p className="mt-4 max-w-xl text-sm text-muted-foreground">
            {target.currentStreamLabel ? (
              <>
                You are in {target.currentStreamLabel}. Choosing a different
                stream moves you to it and to the subjects it is taught with.
              </>
            ) : (
              <>
                Choose your stream. Joining adds you to its stream class and
                every subject assigned to that stream.
              </>
            )}
          </p>
          <JoinCohortForm
            code={target.code}
            streams={target.streams}
            currentStreamId={target.currentStreamCourseId}
          />
        </Card>
      </div>
    );
  }

  const course = target;

  // Already a member: skip the confirmation entirely.
  if (course.alreadyEnrolled) redirect(`/course/${course.id}`);

  return (
    <div className="container-feed py-16">
      <Card className="relative overflow-hidden p-8">
        <span
          className={cn(
            "absolute inset-x-0 top-0 h-1",
            accentClasses(course.accent).rule,
          )}
          aria-hidden
        />

        <p className="text-sm text-muted-foreground">You have been invited to</p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">
          {course.name}
        </h1>

        {(course.section || course.subject) && (
          <p className="mt-1 text-sm text-muted-foreground">
            {[course.section, course.subject].filter(Boolean).join(" · ")}
          </p>
        )}

        <div className="mt-6 flex items-center gap-3">
          <UserAvatar user={course.teacher} className="size-9" />
          <div>
            <p className="text-sm font-medium">
              {displayNameOf(course.teacher)}
            </p>
            <p className="text-xs text-muted-foreground">
              {course._count.enrollments} already in this class
            </p>
          </div>
        </div>

        {course.archived ? (
          <p className="mt-8 rounded-md border border-warning/20 bg-warning-muted px-3 py-2.5 text-sm text-warning">
            This class has been archived, so it is not accepting new students.
          </p>
        ) : (
          <div className="mt-8">
            <JoinConfirm code={code.toUpperCase()} />
          </div>
        )}
      </Card>
    </div>
  );
}
