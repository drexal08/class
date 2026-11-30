import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { ReportCardSheet } from "@/components/school/report-card-sheet";
import { buildStudentReportCard } from "@/lib/data/report-card";
import { requireSchoolAdmin } from "@/lib/sdms/access";

export const metadata: Metadata = { title: "Report card preview" };
export const dynamic = "force-dynamic";

/**
 * One report card, as it will be printed.
 *
 * The preview is the sheet and nothing else: no navigation, no buttons, so
 * what the admin sees is what the paper will hold.
 */
export default async function ReportCardPreviewPage({
  searchParams,
}: {
  searchParams: Promise<{
    school?: string;
    term?: string;
    student?: string;
    scale?: string;
  }>;
}) {
  const { school, term, student, scale } = await searchParams;
  if (!school || !term || !student) notFound();

  await requireSchoolAdmin(school);

  const card = await buildStudentReportCard(student, term);
  if (!card) notFound();

  const factor = Number(scale);
  const zoom = Number.isFinite(factor) && factor > 0 && factor <= 2 ? factor : 1;

  return (
    <div className="report-card-page bg-white p-2">
      <div
        style={{
          width: "792pt",
          transform: `scale(${zoom})`,
          transformOrigin: "top left",
          marginBottom: `-${(1 - zoom) * 100}%`,
        }}
      >
        <ReportCardSheet card={card} />
      </div>
    </div>
  );
}
