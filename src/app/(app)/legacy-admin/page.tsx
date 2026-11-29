import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { Search } from "lucide-react";

import { LegacyBridgeStudents } from "@/components/admin/legacy-bridge-students";
import { TermManager } from "@/components/admin/term-manager";
import { UserDirectory } from "@/components/admin/user-directory";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { getCurrentUser } from "@/lib/auth/session";
import { listStagedBridgeStudents } from "@/lib/data/bridge";
import { getInstitutionStats, listAllUsers } from "@/lib/data/courses";
import { listSchoolTerms, listSchoolsForPlatform } from "@/lib/data/school-admin";

export const metadata: Metadata = { title: "Legacy admin console" };
export const dynamic = "force-dynamic";

export default async function LegacyAdminPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; school?: string }>;
}) {
  const user = await getCurrentUser();
  // A non-admin gets a 404 rather than a "forbidden" that confirms the page.
  if (!user || !user.isAdmin) notFound();

  const { q, school: schoolId } = await searchParams;
  const [stats, users, staged, schools] = await Promise.all([
    getInstitutionStats(),
    listAllUsers(q),
    listStagedBridgeStudents(),
    listSchoolsForPlatform(),
  ]);

  // Terms belong to a school, so one has to be chosen before they can be
  // listed. The first school is the sensible default.
  const selectedSchool =
    schools.find((school) => school.id === schoolId) ?? schools[0] ?? null;
  const terms = selectedSchool
    ? await listSchoolTerms(selectedSchool.id)
    : [];

  return (
    <div className="container-page py-8">
      <h1 className="text-2xl font-semibold tracking-tight">Legacy admin console</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Institution-wide directory and configuration. This is the pre-SDMS admin view.
      </p>

      <dl className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="People" value={stats.users} />
        <Stat label="Active classes" value={stats.courses} />
        <Stat label="Classwork items" value={stats.assignments} />
        <Stat label="Graded submissions" value={stats.graded} />
      </dl>

      <div className="mt-10">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <h2 className="text-lg font-semibold tracking-tight">Directory</h2>

          <form className="relative">
            <Search
              className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              strokeWidth={1.75}
              aria-hidden
            />
            <Input
              name="q"
              defaultValue={q ?? ""}
              placeholder="Search name or email"
              className="w-64 pl-9"
              aria-label="Search users"
            />
          </form>
        </div>

        <div className="mt-4">
          <UserDirectory users={users} viewerId={user.id} />
        </div>
      </div>

      <div className="mt-10">
        <h2 className="text-lg font-semibold tracking-tight">Terms</h2>
        <p className="mt-1 mb-4 max-w-prose text-sm text-muted-foreground">
          Grades and attendance are recorded against a term. Only one term is
          active at a time; it is the default when a gradebook or register is
          opened.
        </p>

        {schools.length > 1 && (
          <div className="mb-4 flex flex-wrap gap-2">
            {schools.map((school) => (
              <Link
                key={school.id}
                href={`/legacy-admin?school=${school.id}`}
                className={
                  school.id === selectedSchool?.id
                    ? "rounded-md bg-secondary px-3 py-1.5 text-sm font-medium"
                    : "rounded-md border border-border px-3 py-1.5 text-sm text-muted-foreground hover:bg-secondary/50"
                }
              >
                {school.name}
              </Link>
            ))}
          </div>
        )}

        {selectedSchool ? (
          <TermManager terms={terms} schoolId={selectedSchool.id} />
        ) : (
          <p className="text-sm text-muted-foreground">
            No school has been created yet.
          </p>
        )}
      </div>

      <div className="mt-10">
        <LegacyBridgeStudents rows={staged} />
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <Card className="p-5">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="mt-1 text-2xl font-semibold tabular-nums">{value}</dd>
    </Card>
  );
}