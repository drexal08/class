import * as React from "react";

import { cn } from "@/lib/utils";

/**
 * The console's panel primitives.
 *
 * These are the pieces the data tab is built from, extracted so the rest of
 * the console can be built from the same parts. A panel is a bordered surface
 * with a small caps header and hairline-divided rows — no shadows, no floating
 * cards, no rounded corners. The structure is carried by the rules rather
 * than by the boxes, which is what makes a dense table of accounts readable.
 */

/** A bordered surface with an optional small-caps header. */
export function Panel({
  className,
  ...props
}: React.ComponentProps<"section">) {
  return (
    <section
      className={cn("border border-border bg-card text-card-foreground", className)}
      {...props}
    />
  );
}

/**
 * The panel header.
 *
 * The title is set in small caps because it labels a group of rows rather
 * than announcing a page: the page already has a heading above it.
 */
export function PanelHeader({
  title,
  description,
  actions,
  className,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
}) {
  return (
    <header
      className={cn(
        "flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3",
        className,
      )}
    >
      <div className="min-w-0">
        <h2 className="text-xs font-semibold uppercase tracking-[0.08em] text-muted-foreground">
          {title}
        </h2>
        {description ? (
          <p className="mt-1 text-sm text-muted-foreground">{description}</p>
        ) : null}
      </div>
      {actions ? (
        <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>
      ) : null}
    </header>
  );
}

/** The rows of a panel, divided by hairlines. */
export function PanelBody({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div className={cn("divide-y divide-border", className)} {...props} />
  );
}

/** The rows of a panel, each with its own padding. */
export function PanelRows({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div className={cn("divide-y divide-border", className)} {...props} />
  );
}

/** One row inside a panel. */
export function PanelRow({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return <div className={cn("px-4 py-4", className)} {...props} />;
}

/** A row whose contents sit on one line and wrap when they must. */
export function PanelRowLine({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "flex flex-wrap items-center justify-between gap-3 px-4 py-3",
        className,
      )}
      {...props}
    />
  );
}

/** The strip of figures at the top of a panel. */
export function PanelStats({
  className,
  ...props
}: React.ComponentProps<"dl">) {
  return (
    <dl
      className={cn(
        "grid grid-cols-2 divide-x divide-y divide-border border-b border-border sm:grid-cols-3 lg:grid-cols-6 lg:divide-y-0",
        className,
      )}
      {...props}
    />
  );
}

/** One figure: a number with a label above it. */
export function PanelStat({
  label,
  value,
}: {
  label: string;
  value: number | string;
}) {
  return (
    <div className="px-4 py-3">
      <dt className="text-xs uppercase tracking-[0.08em] text-muted-foreground">
        {label}
      </dt>
      <dd className="mt-1 text-2xl font-semibold tabular-nums">{value}</dd>
    </div>
  );
}

/** An identifier — a code, a hash, a file name. */
export function PanelCode({
  className,
  ...props
}: React.ComponentProps<"code">) {
  return (
    <code
      className={cn(
        "border border-border bg-secondary px-1.5 py-0.5 font-mono text-xs text-foreground",
        className,
      )}
      {...props}
    />
  );
}

/** The empty state of a panel: a sentence, centred and quiet. */
export function PanelEmpty({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <p className={cn("px-4 py-8 text-center text-sm text-muted-foreground", className)}>
      {children}
    </p>
  );
}
