import { NextResponse } from "next/server";

import { requireUser } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { isStorageConfigured } from "@/lib/env";
import { resolveFileUrl } from "@/lib/storage/s3";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * The images printed on a report card.
 *
 * The bucket is private, so the sheet asks for the image here and is handed a
 * link that works for an hour. Anyone who belongs to the school — a teacher,
 * an admin, a student of one of its cohorts — may read the school crest; a
 * stranger may not.
 */
export async function GET(request: Request) {
  if (!isStorageConfigured()) {
    return NextResponse.json(
      { error: "File storage is not configured." },
      { status: 501 },
    );
  }

  const url = new URL(request.url);
  const key = url.searchParams.get("key") ?? "";
  const schoolId = url.searchParams.get("schoolId") ?? "";

  if (!key || !schoolId) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  if (!key.startsWith(`schools/${schoolId}/report-card/`)) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const user = await requireUser();

  const member = await prisma.schoolMember.findFirst({
    where: { userId: user.id, schoolId, status: "ACTIVE" },
    select: { id: true },
  });
  const student = await prisma.cohortMember.findFirst({
    where: { userId: user.id, cohort: { schoolId } },
    select: { id: true },
  });
  const superuser = user.platformRole === "SUPERUSER";

  if (!member && !student && !superuser) {
    return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  }

  const signed = await resolveFileUrl(key);
  if (!signed) {
    return NextResponse.json(
      { error: "Could not produce a link" },
      { status: 500 },
    );
  }

  return NextResponse.redirect(signed, {
    status: 302,
    headers: { "Cache-Control": "private, no-store" },
  });
}
