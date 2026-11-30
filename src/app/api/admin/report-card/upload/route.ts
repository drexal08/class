import { NextResponse } from "next/server";
import { z } from "zod";

import { requireSchoolAdmin } from "@/lib/sdms/access";
import { isStorageConfigured } from "@/lib/env";
import { createUploadUrl } from "@/lib/storage/s3";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Uploads the images printed on a report card: the crest on the left, the
 * emblem on the right and the stamp in the signature box.
 *
 * The browser puts the file straight into object storage with a short-lived
 * signed request, so the file never travels through this function. Only the
 * key is kept, and the key is turned back into a link when the sheet is
 * printed.
 */

const MAX_IMAGE_BYTES = 4 * 1024 * 1024;

const uploadSchema = z.object({
  schoolId: z.string().min(1),
  kind: z.enum(["crest", "emblem", "stamp"]),
  fileName: z.string().min(1).max(120),
  mimeType: z.enum([
    "image/png",
    "image/jpeg",
    "image/gif",
    "image/webp",
    "image/svg+xml",
  ]),
  size: z.number().int().positive(),
});

function safeName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9.]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(-60);
}

export async function POST(request: Request) {
  if (!isStorageConfigured()) {
    return NextResponse.json(
      { error: "File storage is not configured on this deployment." },
      { status: 501 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  const parsed = uploadSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid request" },
      { status: 400 },
    );
  }

  const { schoolId, kind, fileName, mimeType, size } = parsed.data;
  await requireSchoolAdmin(schoolId);

  if (size > MAX_IMAGE_BYTES) {
    return NextResponse.json(
      { error: "An image must be 4 MB or smaller" },
      { status: 413 },
    );
  }

  const key = `schools/${schoolId}/report-card/${kind}/${crypto.randomUUID()}-${safeName(fileName)}`;
  const uploadUrl = await createUploadUrl({ key, mimeType, size });
  if (!uploadUrl) {
    return NextResponse.json(
      { error: "Could not prepare the upload" },
      { status: 500 },
    );
  }

  return NextResponse.json({ key, uploadUrl });
}
