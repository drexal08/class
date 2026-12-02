import type { Metadata } from "next";
import Link from "next/link";

import { ReportCardPreviewViewport } from "@/components/school/report-card-preview-viewport";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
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
  if (!card) {
    return (
      <div className="container-page py-10">
        <Card className="mx-auto max-w-lg p-6">
          <h1 className="text-xl font-semibold">Your preview is getting ready</h1>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            Choose your level in CLA Bridge to prepare the report card preview.
            Your saved marks will appear here as you enter them.
          </p>
          <Button asChild className="mt-5">
            <Link href="/bridge">Open CLA Bridge</Link>
          </Button>
        </Card>
      </div>
    );
  }

  return (
    <ReportCardPreviewViewport
      card={card}
      topOffset={56}
      fitHeightPoints={612}
      zoom={1}
      closeHref="/bridge"
    />
  );
}
