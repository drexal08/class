import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, FileText } from "lucide-react";

import { TermEmptyState } from "@/components/school/term-empty-state";
import { Card } from "@/components/ui/card";
import { requireUser } from "@/lib/auth/guards";
import { listPublishedReportCards } from "@/lib/data/report-card";
import { listTerms } from "@/lib/data/school";

export const metadata: Metadata = { title: "Report cards" };
export const dynamic = "force-dynamic";

type TermCard = {
  id: string;
  name: string;
  academicYear: string;
  isActive: boolean;
};

/**
 * The student's report cards.
 *
 * A card is the student's own record of a term, so the school opens it when
 * the term is over. The list shows the cards that are open; the teachers of
 * the school see every term, because they are the ones who entered the marks.
 */
export default async function StudentReportsPage() {
  const user = await requireUser();
  const staff = user.role === "TEACHER" || user.platformRole === "SUPERUSER";

  const terms: TermCard[] = staff
    ? await listTerms()
    : await listPublishedReportCards(user.id);

  return (
    <div className="container-feed space-y-5 py-8">
      <h1 className="text-2xl font-semibold tracking-tight">Report cards</h1>

      {terms.length === 0 ? (
        <TermEmptyState
          title={staff ? "No term has been set up yet" : "No report card yet"}
          description={
            staff
              ? "Report cards are produced for a term, so yours appears once your school opens one."
              : "Your school opens each term's report card when the marks are complete. It will appear here as soon as that happens."
          }
        />
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {terms.map((term) => (
            <li key={term.id}>
              <Card className="h-full p-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <span className="rounded-md bg-secondary p-2 text-muted-foreground">
                      <FileText className="size-5" strokeWidth={1.75} aria-hidden />
                    </span>
                    <div>
                      <p className="font-medium">{term.name}</p>
                      <p className="text-sm text-muted-foreground">
                        {term.academicYear}
                        {term.isActive ? " · current term" : ""}
                      </p>
                    </div>
                  </div>
                  <Link
                    href={`/reports/${term.id}`}
                    className="inline-flex items-center gap-1 text-sm underline-offset-4 hover:underline"
                  >
                    Open
                    <ArrowRight className="size-4" aria-hidden />
                  </Link>
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
