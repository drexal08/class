import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { ReportCardPreviewViewport } from "@/components/school/report-card-preview-viewport";
import { buildStudentReportCard, listReportStudents } from "@/lib/data/report-card";
import { listSchoolTerms } from "@/lib/data/school-admin";
import { getCurrentUser } from "@/lib/auth/session";
import { getPendingClaim } from "@/lib/auth/claim";
import { requireSchoolAdmin } from "@/lib/sdms/access";

export const metadata: Metadata = {
  title: "Report card preview",
  robots: { index: false, follow: false, nocache: true },
};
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
  }>;
}) {
  const { school, term, student } = await searchParams;
  if (!school || !term || !student) notFound();

  const user = await getCurrentUser({ allowUnclaimed: true });
  const returnTo = `/report-card-preview?${new URLSearchParams({
    school,
    term,
    student,
  }).toString()}`;
  if (!user) redirect(`/login?next=${encodeURIComponent(returnTo)}`);
  if (await getPendingClaim(user.id)) redirect("/welcome");

  await requireSchoolAdmin(school);

  const [students, terms] = await Promise.all([
    listReportStudents(school),
    listSchoolTerms(school),
  ]);
  if (
    !students.some((entry: { id: string }) => entry.id === student) ||
    !terms.some((entry: { id: string }) => entry.id === term)
  ) {
    notFound();
  }

  const card = await buildStudentReportCard(student, term);
  if (!card) notFound();

  return <ReportCardPreviewViewport card={card} />;
}
