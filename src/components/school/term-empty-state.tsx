import Link from "next/link";
import { CalendarRange, GraduationCap } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { findAdminSchool } from "@/lib/data/school-admin";

/**
 * The "no term yet" state.
 *
 * Grades and attendance are recorded against a term, so until one exists there
 * is nothing to show. The old version of this state was a sentence with no way
 * out — the person who can actually fix it had to know the term manager lived
 * on another page. When the viewer is the school's admin the state now offers
 * the setup screen directly.
 */
export async function TermEmptyState({
  title = "No term configured",
  description = "An administrator needs to create a term before grades and attendance can be recorded.",
  schoolId,
}: {
  title?: string;
  description?: string;
  schoolId?: string | null;
}) {
  const adminSchool = await findAdminSchool(schoolId);

  return (
    <Card className="flex flex-col items-center gap-2 px-6 py-12 text-center">
      <GraduationCap
        className="size-8 text-muted-foreground"
        strokeWidth={1.5}
        aria-hidden
      />
      <p className="font-medium">{title}</p>
      <p className="max-w-sm text-sm text-muted-foreground">{description}</p>

      {adminSchool ? (
        <>
          <p className="mt-2 max-w-sm text-sm text-muted-foreground">
            You administer {adminSchool.name}, so you can set one up now.
          </p>
          <Button asChild className="mt-2">
            <Link href={`/admin?school=${adminSchool.id}&tab=terms`}>
              <CalendarRange aria-hidden />
              Set up a term
            </Link>
          </Button>
        </>
      ) : (
        <p className="mt-2 max-w-sm text-sm text-muted-foreground">
          Ask your school admin to set one up, then this page fills in.
        </p>
      )}
    </Card>
  );
}
