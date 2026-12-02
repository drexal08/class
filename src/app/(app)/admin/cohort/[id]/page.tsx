import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { CohortImport } from "@/components/cohort/cohort-import";
import { CombinationManager } from "@/components/school/combination-manager";
import { Card, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { getCohortRoster } from "@/lib/data/school-roster";
import { requireCohortManager } from "@/lib/sdms/access";
import { currentImportReadiness } from "@/lib/sdms/import-readiness";

export const metadata: Metadata = { title: "Cohort detail" };
export const dynamic = "force-dynamic";

export default async function CohortDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  await requireCohortManager(id);
  const cohort = await getCohortRoster(id);
  if (!cohort) notFound();

  const readiness = await currentImportReadiness();

  // The streams of the class: S4 holds MS1, MS2 and A&H, and each of them
  // is a class of its own inside it.
  const streams = [
    ...new Set(
      cohort.courses
        .map((course: { combination: { name: string } | null }) => course.combination?.name)
        .filter((name: string | undefined): name is string => Boolean(name)),
    ),
  ];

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
        <section>
          <CohortImport
            schoolId={cohort.schoolId}
            cohortId={cohort.id}
            cohortLabel={cohort.label}
            readiness={readiness}
          />
        </section>

        <section>
          <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
            <CardTitle>Roster ({cohort.members.length})</CardTitle>
            <div className="flex gap-2">
              <Badge variant={cohort.members.some((m: { status: string }) => m.status !== "ACTIVE") ? "secondary" : "outline"}>
                Show all
              </Badge>
            </div>
          </div>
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
                {cohort.members.map((member: {
                  id: string;
                  status: string;
                  claimedAt: Date | null;
                  lastSignInAt: Date | null;
                  user: { studentCode: string | null; displayName: string | null; gender: string | null };
                  disputes: Array<{ id: string }>;
                }) => (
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
        </section>

        <section>
          <CombinationManager schoolId={cohort.schoolId} />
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
                        : course.section
                          ? `${course.subject ?? course.name} · ${course.section}`
                        : course.combination
                          ? `Stream ${course.combination.name}`
                          : course.subject ?? "Subject"}
                    </p>
                  </div>
                  <Badge variant="outline">
                    {course.kind === "HOMEROOM"
                      ? "Class"
                      : course.section
                        ? "Subject"
                        : "Stream"}
                  </Badge>
                </div>
              </Card>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
