import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { ReportCardSheet } from "@/components/school/report-card-sheet";
import {
  buildStudentReportCard,
  canViewUnpublishedReportCard,
  reportCardIsPublished,
} from "@/lib/data/report-card";
import { requireUser } from "@/lib/auth/guards";

export const metadata: Metadata = { title: "Report card" };
export const dynamic = "force-dynamic";

/**
 * The student's own report card for one term.
 *
 * A card is the student's record of a term, so the school opens it when the
 * term is over. Until then the student sees that it is not ready yet, and the
 * teachers of the school can still open it — they are the ones who entered
 * the marks.
 */
export default async function ReportCardPage({
  params,
}: {
  params: Promise<{ termId: string }>;
}) {
  const { termId } = await params;
  const user = await requireUser();

  const card = await buildStudentReportCard(user.id, termId);
  if (!card) notFound();

  const published = await reportCardIsPublished(user.id, termId);
  const privileged = await canViewUnpublishedReportCard(user.id, termId);

  if (!published && !privileged) {
    return <NotPublishedYet />;
  }

  return (
    <div className="report-card-print-root report-card-page container-page py-8 print:py-0">
      <ReportCardSheet card={card} />
    </div>
  );
}

/** The page a student sees while the school has not opened the card yet. */
function NotPublishedYet() {
  return (
    <div className="container-page py-12">
      <div className="mx-auto max-w-xl rounded-lg border border-border bg-card p-8 text-center">
        <h1 className="text-xl font-semibold tracking-tight">
          Your report card is not ready yet
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          Your school opens each term&apos;s report card when the marks are
          complete. You will be able to open, download and print it here as
          soon as that happens.
        </p>
      </div>
    </div>
  );
}
