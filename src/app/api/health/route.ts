import { NextResponse } from "next/server";

import { getHealthReport } from "@/lib/health";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Liveness plus a summary of which optional integrations are wired up. */
export async function GET() {
  const report = await getHealthReport();

  return NextResponse.json(report, { status: report.ok ? 200 : 503 });
}
