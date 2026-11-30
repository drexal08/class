"use client";

import { Button } from "@/components/ui/button";

/** Opens the browser's print dialogue for the sheets on the page. */
export function PrintButton({ label = "Print" }: { label?: string }) {
  return (
    <Button type="button" variant="outline" size="sm" onClick={() => window.print()}>
      {label}
    </Button>
  );
}
