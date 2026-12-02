"use client";

import { useEffect, useRef, useState } from "react";

import type { ReportCard } from "@/lib/school/report-card";
import { ReportCardSheet } from "./report-card-sheet";

const SHEET_WIDTH = 792 * (96 / 72);
const SHEET_HEIGHT = 612 * (96 / 72);
const VIEWPORT_GUTTER = 24;

/** Fits one complete landscape report sheet inside its current viewport. */
export function ReportCardPreviewViewport({ card }: { card: ReportCard }) {
  const viewportRef = useRef<HTMLElement>(null);
  const [scale, setScale] = useState(0.5);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;

    const resize = () => {
      const width = Math.max(viewport.clientWidth - VIEWPORT_GUTTER, 1);
      const height = Math.max(viewport.clientHeight - VIEWPORT_GUTTER, 1);
      setScale(Math.min(width / SHEET_WIDTH, height / SHEET_HEIGHT));
    };

    const observer = new ResizeObserver(resize);
    observer.observe(viewport);
    resize();
    return () => observer.disconnect();
  }, []);

  return (
    <main
      ref={viewportRef}
      className="fixed inset-0 grid place-items-center overflow-hidden bg-white"
      aria-label="Report card preview"
    >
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
