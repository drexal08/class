import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { CohortImport } from "@/components/cohort/cohort-import";
import { CombinationManager } from "@/components/school/combination-manager";
import { Card, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { getCohortRoster, getCohortStreams } from "@/lib/data/school-roster";
import { requireCohortManager } from "@/lib/sdms/access";
import { currentImportReadiness } from "@/lib/sdms/import-readiness";

export const metadata: Metadata = { title: "Cohort detail" };
export const dynamic = "force-dynamic";

type RosterMember = {
  id: string;
  userId: string;
  status: string;
  claimedAt: Date | null;
  lastSignInAt: Date | null;
  user: {
    studentCode: string | null;
    displayName: string | null;
    gender: string | null;
  };
  disputes: Array<{ id: string }>;
};

/** One stream's students, rendered inside a fold on the cohort page. */
function RosterTable({ members }: { members: RosterMember[] }) {
  if (members.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        No students in this stream yet.
      </p>
    );
  }
  return (
    <div className="rounded-lg border border-border overflow-hidden">
      <table className="w-full">
        <thead className="bg-secondary">
          <tr>
            <th className="text-left p-3 text-sm font-medium">Code</th>
            <th className="text-left p-3 text-sm font-medium">Name</th>
            <th className="text-left p-3 text-sm font-medium">Gender</th>
            <th className="text-left p-3 text-sm font-medium">Claimed</th>
            <th className="text-left p-3 text-sm font-medium">Last sign-in</th>
            <th className="text-left p-3 text-sm font-medium">Status</th>
            <th className="text-left p-3 text-sm font-medium">Dispute</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {members.map((member) => (
            <tr key={member.id}>
              <td className="p-3 text-sm font-mono">{member.user.studentCode ?? "—"}</td>
              <td className="p-3 text-sm">{member.user.displayName ?? "—"}</td>
              <td className="p-3 text-sm">{member.user.gender ?? "—"}</td>
              <td className="p-3 text-sm">
                {member.claimedAt
                  ? member.claimedAt.toLocaleString()
                  : <span className="text-muted-foreground">Not claimed</span>}
              </td>
              <td className="p-3 text-sm">
                {member.lastSignInAt
                  ? member.lastSignInAt.toLocaleString()
                  : <span className="text-muted-foreground">Never</span>}
              </td>
              <td className="p-3 text-sm">
                <Badge variant={member.status === "ACTIVE" ? "default" : "outline"}>
                  {member.status}
                </Badge>
              </td>
              <td className="p-3 text-sm">
                {member.disputes.length > 0 ? (
                  <Badge variant="danger">Disputed</Badge>
                ) : (
                  <span className="text-muted-foreground">—</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** A stream's students in a fold, matching the subjects-by-stream console. */
function StreamFold({
  label,
  members,
}: {
  label: string;
  members: RosterMember[];
}) {
  return (
    <details className="rounded-lg border border-border bg-card">
      <summary className="cursor-pointer px-4 py-3 text-sm font-semibold">
        {label}
        <span className="ml-2 font-normal text-muted-foreground">
          {members.length} {members.length === 1 ? "student" : "students"}
        </span>
      </summary>
      <div className="border-t border-border p-4">
        <RosterTable members={members} />
      </div>
    </details>
  );
}

export default async function CohortDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  await requireCohortManager(id);
  const [cohort, streamClasses, readiness] = await Promise.all([
    getCohortRoster(id),
    getCohortStreams(id),
    currentImportReadiness(),
  ]);
  if (!cohort) notFound();

  // The streams of the class: S4 holds MS1, MS2 and A&H, and each of them
  // is a class of its own inside it.
  const streams = [
    ...new Set(
      cohort.courses
        .map((course: { combination: { name: string } | null }) => course.combination?.name)
        .filter((name: string | undefined): name is string => Boolean(name)),
    ),
  ];

  // Group the roster by the stream class each student is enrolled in, so the
  // page opens as foldable streams rather than one long list.
  const members = cohort.members as RosterMember[];
  const streamByUser = new Map<string, string>();
  for (const stream of streamClasses) {
    for (const enrollment of stream.enrollments) {
      if (!streamByUser.has(enrollment.userId)) {
        streamByUser.set(enrollment.userId, stream.id);
      }
    }
  }
  const membersByStream = new Map<string, RosterMember[]>();
  const unassigned: RosterMember[] = [];
  for (const member of members) {
    const streamId = streamByUser.get(member.userId);
    if (!streamId) {
      unassigned.push(member);
      continue;
    }
    const group = membersByStream.get(streamId);
    if (group) group.push(member);
    else membersByStream.set(streamId, [member]);
  }

  return (
    <div className="container-page py-8">
      <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{cohort.label}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {cohort.grade} · {streams.length > 0 ? streams.join(", ") : cohort.combination.name} ·{" "}
            {cohort.academicYear}/{cohort.academicYear + 1}
            · {cohort.school.name}
          </p>
        </div>
        <div className="flex gap-2">
          <code className="rounded bg-secondary px-2 py-1 font-mono text-sm">
            {cohort.joinCodes[0]?.code ?? "—"}
          </code>
          <a
            href={`/api/admin/cohort/${cohort.id}/claim-status.csv`}
            className="text-sm text-accent hover:underline"
          >
            Export claim status CSV
          </a>
        </div>
      </div>

      <div className="space-y-6">
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <CardTitle>Roster ({members.length})</CardTitle>
            {streamClasses.length > 0 && (
              <span className="text-xs text-muted-foreground">
                {streamClasses.length}{" "}
                {streamClasses.length === 1 ? "stream" : "streams"}
              </span>
            )}
          </div>
          {streamClasses.length === 0 ? (
            <RosterTable members={members} />
          ) : (
            streamClasses.map((stream) => (
              <StreamFold
                key={stream.id}
                label={stream.combination?.name ?? stream.name}
                members={membersByStream.get(stream.id) ?? []}
              />
            ))
          )}
          {unassigned.length > 0 && (
            <StreamFold label="No stream" members={unassigned} />
          )}
        </section>

        <section>
          <CardTitle className="mb-4">Classes</CardTitle>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {cohort.courses.map((course: {
                  id: string;
                  name: string;
                  subject: string | null;
                  section: string | null;
                  kind: string;
                  combination: { name: string } | null;
                }) => (
              <Card key={course.id} className="p-4">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="font-medium">{course.name}</p>
                    <p className="text-sm text-muted-foreground">
                    {course.kind === "HOMEROOM"
                        ? "The class of the year group"
                        : course.kind === "STREAM"
                          ? `Student roster · ${course.combination?.name ?? course.name}`
                          : course.section
                            ? `${course.subject ?? course.name} · ${course.section}`
                            : course.subject ?? "Subject"}
                    </p>
                  </div>
                  <Badge variant="outline">
                    {course.kind === "HOMEROOM" ? "Class" : course.kind === "STREAM" ? "Stream roster" : "Subject"}
                  </Badge>
                </div>
              </Card>
            ))}
          </div>
        </section>

        <section>
          <CombinationManager schoolId={cohort.schoolId} />
        </section>

        <section>
          <CardTitle className="mb-4">Import</CardTitle>
          <CohortImport
            schoolId={cohort.schoolId}
            cohortId={cohort.id}
            cohortLabel={cohort.label}
            readiness={readiness}
          />
        </section>
      </div>
    </div>
  );
}
