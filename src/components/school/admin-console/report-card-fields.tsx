"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { Image as ImageIcon, Upload } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { GradingBand } from "@/lib/school/report-card";

/**
 * One printed image: uploaded into object storage, or pasted as a URL.
 *
 * The upload puts the file straight into the bucket with a signed request, so
 * the sheet can print it later without the file travelling through the
 * application.
 */
export function ReportCardImageField({
  schoolId,
  kind,
  label,
  name,
  defaultValue,
  defaultUrl,
}: {
  schoolId: string;
  kind: "crest" | "emblem" | "stamp";
  label: string;
  name: string;
  defaultValue: string;
  defaultUrl: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [key, setKey] = useState(defaultValue);
  const [url, setUrl] = useState(defaultUrl);
  const [imagePreviewUrl, setImagePreviewUrl] = useState(defaultUrl);
  const previewObjectUrl = useRef<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(
    () => () => {
      if (previewObjectUrl.current) URL.revokeObjectURL(previewObjectUrl.current);
    },
    [],
  );

  async function upload(file: File) {
    setBusy(true);
    try {
      const presign = await fetch("/api/admin/report-card/upload", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          schoolId,
          kind,
          fileName: file.name,
          mimeType: file.type || "image/png",
          size: file.size,
        }),
      });
      const data = (await presign.json().catch(() => ({}))) as {
        key?: string;
        uploadUrl?: string;
        error?: string;
      };
      if (!presign.ok || !data.uploadUrl || !data.key) {
        toast.error(data.error ?? "Could not start the upload");
        return;
      }

      const put = await fetch(data.uploadUrl, {
        method: "PUT",
        headers: { "Content-Type": file.type || "image/png" },
        body: file,
      });
      if (!put.ok) {
        toast.error("The upload was refused by the bucket.");
        return;
      }

      const objectUrl = URL.createObjectURL(file);
      if (previewObjectUrl.current) {
        URL.revokeObjectURL(previewObjectUrl.current);
      }
      previewObjectUrl.current = objectUrl;
      setKey(data.key);
      setUrl("");
      setImagePreviewUrl(objectUrl);
      toast.success(`${label} uploaded`);
    } catch {
      toast.error("The upload failed.");
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  return (
    <div className="space-y-1.5">
      <Label>{label}</Label>
      <input type="hidden" name={name} value={key} />
      <div className="flex items-center gap-2">
        <Input
          aria-label={`${label} URL`}
          value={url}
          placeholder="https://…"
          onChange={(event) => {
            setUrl(event.target.value);
            setImagePreviewUrl(event.target.value.trim());
            if (event.target.value) setKey("");
          }}
        />
        <input
          ref={inputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/svg+xml"
          className="sr-only"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) void upload(file);
          }}
        />
        <Button
          type="button"
          variant="outline"
          size="icon"
          disabled={busy}
          aria-label={`Upload ${label.toLowerCase()}`}
          onClick={() => inputRef.current?.click()}
        >
          <Upload strokeWidth={1.75} />
        </Button>
      </div>
      {imagePreviewUrl ? (
        <div className="flex min-h-28 items-center justify-center rounded-md border border-border bg-muted/30 p-2">
          <Image
            src={imagePreviewUrl}
            alt={`${label} preview`}
            width={320}
            height={180}
            unoptimized
            className="max-h-32 w-auto max-w-full object-contain"
          />
        </div>
      ) : null}
      {url || key ? (
        <p className="flex items-center gap-1 text-xs text-muted-foreground">
          <ImageIcon className="size-3" />
          {key
            ? "Uploaded — save the template to keep it"
            : "Printed from this address"}
        </p>
      ) : null}
    </div>
  );
}

/** The grading scale, one editable row per band. */
export function ReportCardGradingScaleEditor({
  bands,
}: {
  bands: GradingBand[];
}) {
  const [rows, setRows] = useState(bands);

  function update(index: number, patch: Partial<GradingBand>) {
    setRows((current) =>
      current.map((row, position) =>
        position === index ? { ...row, ...patch } : row,
      ),
    );
  }

  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium">Grading scale</legend>
      <div className="overflow-x-auto border border-border">
        <table className="w-full min-w-[640px] border-collapse text-sm">
          <thead>
            <tr className="border-b border-border text-left">
              <th className="px-3 py-2 micro-label">From</th>
              <th className="px-3 py-2 micro-label">To</th>
              <th className="px-3 py-2 micro-label">Grade</th>
              <th className="px-3 py-2 micro-label">Points</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows.map((row, index) => (
              <tr key={`${row.label}-${index}`}>
                <td className="px-2 py-1">
                  <Input
                    aria-label={`Band ${index + 1} from`}
                    name="scaleMin"
                    type="number"
                    value={row.min}
                    onChange={(event) =>
                      update(index, { min: Number(event.target.value) })
                    }
                    className="h-8 w-20"
                  />
                </td>
                <td className="px-2 py-1">
                  <Input
                    aria-label={`Band ${index + 1} to`}
                    name="scaleMax"
                    type="number"
                    value={row.max}
                    onChange={(event) =>
                      update(index, { max: Number(event.target.value) })
                    }
                    className="h-8 w-20"
                  />
                </td>
                <td className="px-2 py-1">
                  <Input
                    aria-label={`Band ${index + 1} grade`}
                    name="scaleLabel"
                    value={row.label}
                    onChange={(event) => update(index, { label: event.target.value })}
                    className="h-8 w-20"
                  />
                </td>
                <td className="px-2 py-1">
                  <Input
                    aria-label={`Band ${index + 1} points`}
                    name="scaleCore"
                    value={row.corePoints}
                    onChange={(event) =>
                      update(index, { corePoints: event.target.value })
                    }
                    className="h-8 w-24"
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() =>
          setRows((current) => [
            ...current,
            { min: 0, max: 0, label: "", corePoints: "" },
          ])
        }
      >
        Add a band
      </Button>
    </fieldset>
  );
}
