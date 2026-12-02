"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { X } from "lucide-react";

import { Button } from "@/components/ui/button";
import type { ReportCard } from "@/lib/school/report-card";
import {
  layoutReportCardTable,
  reportCardFooterOffset,
} from "@/lib/school/report-card-layout";
import { ReportCardSheet } from "./report-card-sheet";
import {
  REPORT_LEGEND_HEIGHT,
  REPORT_LEGEND_TOP,
} from "./report-card-footer";

const SHEET_WIDTH = 792 * (96 / 72);
const SHEET_HEIGHT = 612 * (96 / 72);
const VIEWPORT_GUTTER = 24;
const REPORT_CONTENT_TOP = 66;
const REPORT_TITLE_GAP = 24;
const REPORT_TABLE_TOP = 215.64;
const REPORT_TABLE_INSET = 1.08;

/** Fits one complete landscape report sheet inside its current viewport. */
export function ReportCardPreviewViewport({
  card,
  topOffset = 0,
  zoom = 1.035,
  closeHref,
}: {
  card: ReportCard;
  topOffset?: number;
  zoom?: number;
  closeHref?: string;
}) {
  const viewportRef = useRef<HTMLElement>(null);
  const [scale, setScale] = useState(0.5);
  const layout = layoutReportCardTable(card.subjects, {
    top: REPORT_TABLE_TOP,
    inset: REPORT_TABLE_INSET,
  });
  const contentBottom = REPORT_LEGEND_TOP + reportCardFooterOffset(layout) + REPORT_LEGEND_HEIGHT + 12;
  const contentHeight = (contentBottom - REPORT_CONTENT_TOP) * (96 / 72);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;

    const resize = () => {
      const width = Math.max(viewport.clientWidth - VIEWPORT_GUTTER, 1);
      const height = Math.max(
        viewport.clientHeight - VIEWPORT_GUTTER - REPORT_TITLE_GAP,
        1,
      );
      setScale(Math.min(width / SHEET_WIDTH, height / contentHeight) * zoom);
    };

    const observer = new ResizeObserver(resize);
    observer.observe(viewport);
    resize();
    return () => observer.disconnect();
  }, [contentHeight, zoom]);

  const sheetTop = REPORT_TITLE_GAP - REPORT_CONTENT_TOP * (96 / 72) * scale;

  return (
    <main
      ref={viewportRef}
      className="fixed inset-x-0 bottom-0 grid place-items-center overflow-hidden bg-white"
      style={{ top: `${topOffset}px` }}
      aria-label="Report card preview"
    >
      {closeHref ? (
        <Button asChild variant="outline" size="icon" className="absolute right-4 top-3 z-10 shadow-sm">
          <Link href={closeHref} aria-label="Close report preview and return to CLA Bridge">
            <X aria-hidden />
          </Link>
        </Button>
      ) : null}
      <div
        style={{
          position: "absolute",
          left: "50%",
          top: 0,
          width: `${SHEET_WIDTH}px`,
          height: `${SHEET_HEIGHT}px`,
          transform: `translate(-50%, ${sheetTop}px) scale(${scale})`,
          transformOrigin: "top center",
        }}
      >
        <ReportCardSheet card={card} />
      </div>
    </main>
  );
}
