import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { ReportCardSheet } from "@/components/school/report-card-sheet";
import { requireUser } from "@/lib/auth/guards";
import { buildBridgeReportCard } from "@/lib/data/bridge-report-card";

export const metadata: Metadata = { title: "Your report card" };
export const dynamic = "force-dynamic";

/**
 * The student's own report card, as the CLA Bridge sees it.
 *
 * This is a preview of the sheet the school prints, filled with the marks the
 * student has entered in the bridge. It is not an official report, and the
 * sheet says so at the foot.
 */
export default async function BridgeReportCardPage() {
  const user = await requireUser();
  const card = await buildBridgeReportCard(user.id);
  if (!card) notFound();

  return (
    <div className="report-card-page bg-white p-2">
      <ReportCardSheet card={card} />
    </div>
  );
}
