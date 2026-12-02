"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { X } from "lucide-react";

import { Button } from "@/components/ui/button";
import type { ReportCard } from "@/lib/school/report-card";
import { ReportCardSheet } from "./report-card-sheet";

const SHEET_WIDTH = 792 * (96 / 72);
const SHEET_HEIGHT = 612 * (96 / 72);
const VIEWPORT_GUTTER = 24;

/** Fits one complete landscape report sheet inside its current viewport. */
export function ReportCardPreviewViewport({
  card,
  topOffset = 0,
  fitHeightPoints = 612,
  zoom = 1.035,
  closeHref,
}: {
  card: ReportCard;
  topOffset?: number;
  fitHeightPoints?: number;
  zoom?: number;
  closeHref?: string;
}) {
  const viewportRef = useRef<HTMLElement>(null);
  const [scale, setScale] = useState(0.5);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;

    const resize = () => {
      const width = Math.max(viewport.clientWidth - VIEWPORT_GUTTER, 1);
      const height = Math.max(viewport.clientHeight - VIEWPORT_GUTTER, 1);
      const contentHeight = fitHeightPoints * (96 / 72);
      setScale(Math.min(width / SHEET_WIDTH, height / contentHeight) * zoom);
    };

    const observer = new ResizeObserver(resize);
    observer.observe(viewport);
    resize();
    return () => observer.disconnect();
  }, [fitHeightPoints, zoom]);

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
          top: "50%",
          width: `${SHEET_WIDTH}px`,
          height: `${SHEET_HEIGHT}px`,
          transform: `translate(-50%, -50%) scale(${scale})`,
          transformOrigin: "center",
        }}
      >
        <ReportCardSheet card={card} />
      </div>
    </main>
  );
}
