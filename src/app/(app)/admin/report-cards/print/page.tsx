import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { ReportCardSheet } from "@/components/school/report-card-sheet";
import { PrintButton } from "@/components/school/print-button";
import { buildStudentReportCard, listReportStudents } from "@/lib/data/report-card";
import { requireSchoolAdmin } from "@/lib/sdms/access";

export const metadata: Metadata = { title: "Print report cards" };
export const dynamic = "force-dynamic";

/**
 * Every report card of a class, one sheet per student.
 *
 * This is the end-of-term run: the admin opens it, the browser prints it, and
 * each student gets a page. The sheet is the page, so the print styles do the
 * rest.
 */
export default async function PrintReportCardsPage({
  searchParams,
}: {
  searchParams: Promise<{ school?: string; term?: string; cohort?: string }>;
}) {
  const { school, term, cohort } = await searchParams;
  if (!school || !term) notFound();

  await requireSchoolAdmin(school);

  const students = await listReportStudents(school, { cohortId: cohort });
  const cards = [];
  for (let offset = 0; offset < students.length; offset += 6) {
    const batch = students.slice(offset, offset + 6);
    const built = await Promise.all(
      batch.map((student) => buildStudentReportCard(student.id, term)),
    );
    cards.push(...built.filter((card): card is NonNullable<typeof card> => card !== null));
  }
  cards.sort((a, b) => a.student.className.localeCompare(b.student.className) || a.student.name.localeCompare(b.student.name));

  return (
    <div className="report-card-print-root bg-white">
      <div className="print-hide flex items-center justify-between border-b border-border px-4 py-3">
        <p className="text-sm font-medium">
          {cards.length} report card{cards.length === 1 ? "" : "s"}
        </p>
        <PrintButton />
      </div>
      {cards.map((card) => (
        <div key={card.student.registrationNumber + card.student.name} className="report-card-thumbnail">
          <div className="report-card-page">
            <ReportCardSheet card={card} />
          </div>
        </div>
      ))}
    </div>
  );
}
