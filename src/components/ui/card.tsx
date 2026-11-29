import * as React from "react";

import { cn } from "@/lib/utils";

/**
 * The shared surfaces.
 *
 * A card is a bordered panel, not a floating sheet: the structure comes from
 * the hairline border and the rule between the header and the body, not from
 * a shadow. Shadows are reserved for things that genuinely float — menus,
 * dialogs and overlays.
 */

/**
 * One part of a card.
 *
 * Every part is the same element with a different slot name and a different
 * set of classes, so the shape is written once here instead of six times
 * over.
 */
function part(
  slot: string,
  classes: string,
): React.FC<React.ComponentProps<"div">> {
  const Component = ({ className, ...props }: React.ComponentProps<"div">) => (
    <div data-slot={slot} className={cn(classes, className)} {...props} />
  );
  Component.displayName = slot;
  return Component;
}

const Card = part(
  "card",
  "rounded-lg border border-border bg-card text-card-foreground",
);
const CardHeader = part("card-header", "flex flex-col gap-1 p-4");
const CardTitle = part(
  "card-title",
  "text-sm font-semibold leading-tight tracking-tight",
);
const CardDescription = part(
  "card-description",
  "text-xs text-muted-foreground",
);
const CardContent = part("card-content", "p-4 pt-0");
const CardFooter = part("card-footer", "flex items-center p-4 pt-0");

export { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter };
