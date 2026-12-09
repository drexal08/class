"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Grid2X2, List, Printer } from "lucide-react";

import { Button } from "@/components/ui/button";
import type { ReportCard } from "@/lib/school/report-card";
import { groupReportCardsByClass } from "@/lib/school/report-card-groups";
import {
  layoutReportCardTable,
  reportCardFooterOffset,
} from "@/lib/school/report-card-layout";
import { ReportCardSheet } from "@/components/school/report-card-sheet";
import {
  REPORT_LEGEND_HEIGHT,
  REPORT_LEGEND_TOP,
} from "@/components/school/report-card-footer";

const SHEET_WIDTH = 792 * (96 / 72);
const SHEET_HEIGHT = 612 * (96 / 72);
const CONTENT_TOP = 66;
const TABLE_TOP = 215.64;
const TABLE_INSET = 1.08;

type ViewMode = "sidebar" | "grid";

/** Select a report thumbnail, inspect it at sheet size, then print one or all. */
export function ReportCardPrintViewer({ cards }: { cards: ReportCard[] }) {
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [viewMode, setViewMode] = useState<ViewMode>("sidebar");
  const [printCards, setPrintCards] = useState<ReportCard[] | null>(null);
  const previewRef = useRef<HTMLElement>(null);
  const [scale, setScale] = useState(0.5);
  const printStarted = useRef(false);
  const selectedCard = cards[selectedIndex] ?? null;

  /**
   * Group the whole run, not one page of it.
   *
   * Slicing a page of thumbnails first put every Arts and Humanities card on
   * page one and the sidebar looked as if the other streams had no cards.
   */
  const groups = useMemo(() => groupReportCardsByClass(cards), [cards]);

  const selectedLayout = selectedCard
    ? layoutReportCardTable(selectedCard.subjects, { top: TABLE_TOP, inset: TABLE_INSET })
    : null;
  const contentHeight = selectedLayout
    ? (REPORT_LEGEND_TOP + reportCardFooterOffset(selectedLayout) + REPORT_LEGEND_HEIGHT + 12 - CONTENT_TOP) * (96 / 72)
    : SHEET_HEIGHT;

  useEffect(() => {
    const stage = previewRef.current;
    if (!stage) return;
    const resize = () => {
      const width = Math.max(stage.clientWidth - 32, 1);
      const height = Math.max(stage.clientHeight - 48, 1);
      setScale(Math.min(width / SHEET_WIDTH, height / contentHeight) * 1.035);
    };
    const observer = new ResizeObserver(resize);
    observer.observe(stage);
    resize();
    return () => observer.disconnect();
  }, [contentHeight, viewMode]);

  useEffect(() => {
    if (!printCards || printStarted.current) return;
    printStarted.current = true;
    const frame = requestAnimationFrame(() => window.print());
    return () => cancelAnimationFrame(frame);
  }, [printCards]);

  useEffect(() => {
    const afterPrint = () => {
      printStarted.current = false;
      setPrintCards(null);
    };
    window.addEventListener("afterprint", afterPrint);
    return () => window.removeEventListener("afterprint", afterPrint);
  }, []);

  const chooseCard = (index: number) => {
    setSelectedIndex(index);
    setViewMode("sidebar");
  };
  const printOne = () => selectedCard && setPrintCards([selectedCard]);
  const printAll = () => cards.length > 0 && setPrintCards(cards);
  const sheetTop = 24 - CONTENT_TOP * (96 / 72) * scale;

  return (
    <div className="report-card-print-root bg-white">
      <header className="report-card-print-toolbar print-hide flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3">
        <div>
          <p className="text-sm font-semibold">{cards.length} report card{cards.length === 1 ? "" : "s"}</p>
          <p className="text-xs text-muted-foreground">Cards are grouped by class and stream for printing.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" disabled={!selectedCard} onClick={printOne}>
            <Printer aria-hidden /> Print selected
          </Button>
          <Button size="sm" disabled={cards.length === 0} onClick={printAll}>
            <Printer aria-hidden /> Print all cards
          </Button>
        </div>
      </header>

      {viewMode === "sidebar" ? (
        <div className="report-card-print-screen print-hide flex min-h-[560px] h-[calc(100dvh-9rem)] overflow-hidden border-b border-border">
          <aside className="flex w-72 shrink-0 flex-col border-r border-border bg-card">
            <div className="flex items-center justify-between border-b border-border px-3 py-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Report cards</p>
              <Button variant="outline" size="icon" aria-label="Show thumbnail grid" onClick={() => setViewMode("grid")}>
                <Grid2X2 aria-hidden />
              </Button>
            </div>
            <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-2">
              {groups.map(([stream, streamCards]) => (
                <details key={stream} open className="rounded border border-border">
                  <summary className="sticky top-0 z-10 cursor-pointer bg-card px-2 py-2 text-xs font-semibold">
                    {stream} <span className="font-normal text-muted-foreground">({streamCards.length})</span>
                  </summary>
                  <div className="space-y-2 p-2">
                    {streamCards.map(({ card, index }) => (
                      <ReportCardThumbnail
                        key={`${card.student.registrationNumber}-${card.student.name}`}
                        card={card}
                        selected={selectedIndex === index}
                        onSelect={() => setSelectedIndex(index)}
                        compact
                      />
                    ))}
                  </div>
                </details>
              ))}
            </div>
          </aside>
          <section ref={previewRef} className="relative min-w-0 flex-1 overflow-hidden bg-white" aria-label="Selected report card preview">
            {selectedCard ? (
              <div style={{ position: "absolute", left: "50%", top: 0, width: `${SHEET_WIDTH}px`, height: `${SHEET_HEIGHT}px`, transform: `translate(-50%, ${sheetTop}px) scale(${scale})`, transformOrigin: "top center" }}>
                <ReportCardSheet card={selectedCard} />
              </div>
            ) : <p className="p-8 text-sm text-muted-foreground">No report cards are available for this class.</p>}
          </section>
        </div>
      ) : (
        <section className="report-card-print-screen print-hide min-h-[560px] p-4" aria-label="Report card thumbnail grid">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <p className="text-sm font-semibold">Choose a report card</p>
              <p className="text-xs text-muted-foreground">
                {groups.length} class{groups.length === 1 ? "" : "es"} · {cards.length} card{cards.length === 1 ? "" : "s"}
              </p>
            </div>
            <Button variant="outline" size="sm" onClick={() => setViewMode("sidebar")}><List aria-hidden /> Sidebar view</Button>
          </div>
          <div className="max-h-[calc(100dvh-13rem)] space-y-4 overflow-y-auto">
            {groups.map(([stream, streamCards]) => (
              <details key={stream} open className="rounded-md border border-border p-3">
                <summary className="mb-3 cursor-pointer text-sm font-semibold">
                  {stream} <span className="font-normal text-muted-foreground">({streamCards.length} students)</span>
                </summary>
                <div className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-4">
                  {streamCards.map(({ card, index }) => (
                    <ReportCardThumbnail
                      key={`${card.student.registrationNumber}-${card.student.name}`}
                      card={card}
                      selected={selectedIndex === index}
                      onSelect={() => chooseCard(index)}
                    />
                  ))}
                </div>
              </details>
            ))}
          </div>
        </section>
      )}

      {printCards ? (
        <div className="report-card-print-pages" aria-hidden="true">
          {printCards.map((card) => (
            <div key={`${card.student.registrationNumber}-${card.student.name}`} className="report-card-print-page">
              <ReportCardSheet card={card} />
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function ReportCardThumbnail({
  card,
  selected,
  onSelect,
  compact = false,
}: {
  card: ReportCard;
  selected: boolean;
  onSelect: () => void;
  compact?: boolean;
}) {
  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={`Select ${card.student.name}, ${card.student.className}, ${card.student.registrationNumber}`}
      onClick={onSelect}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onSelect();
        }
      }}
      aria-pressed={selected}
      className={`block w-full rounded-md border p-2 text-left transition-colors [contain-intrinsic-size:auto_190px] [content-visibility:auto] ${selected ? "border-primary bg-primary/5 ring-1 ring-primary/25" : "border-border bg-background hover:bg-secondary/50"}`}
    >
      <div className={`report-card-picker-thumbnail ${compact ? "h-[150px]" : "h-[158px]"}`}>
        <div style={{ position: "absolute", left: 0, top: 0, width: `${SHEET_WIDTH}px`, height: `${SHEET_HEIGHT}px`, transform: "scale(0.18)", transformOrigin: "top left" }}>
          <ReportCardSheet card={card} />
        </div>
      </div>
      <p className="mt-1 truncate text-xs font-semibold">{card.student.name}</p>
      <p className="truncate text-[11px] text-muted-foreground">{card.student.className} · {card.student.registrationNumber}</p>
    </div>
  );
}
