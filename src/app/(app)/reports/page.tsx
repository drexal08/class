import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, FileText } from "lucide-react";

import { TermEmptyState } from "@/components/school/term-empty-state";
import { Card } from "@/components/ui/card";
import { listTerms } from "@/lib/data/school";

export const metadata: Metadata = { title: "Report cards" };
export const dynamic = "force-dynamic";

/**
 * The student's report cards.
 *
 * The dashboard only links the current term, so this page is how a student
 * reaches last term's card.
 */
export default async function StudentReportsPage() {
  const terms = await listTerms();

  return (
    <div className="container-feed space-y-5 py-8">
      <h1 className="text-2xl font-semibold tracking-tight">Report cards</h1>

      {terms.length === 0 ? (
        <TermEmptyState
          title="No term has been set up yet"
          description="Report cards are produced for a term, so yours appears once your school opens one."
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
