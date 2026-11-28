"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { ChevronLeft, ChevronRight, MoreHorizontal } from "lucide-react";

export interface PaginationProps {
  totalItems: number;
  pageSize: number;
  currentPage: number;
  onPageChange: (page: number) => void;
  className?: string;
  showPageSize?: boolean;
  pageSizeOptions?: number[];
  showTotal?: boolean;
  showFirstLast?: boolean;
  maxPageButtons?: number;
}

export function Pagination({
  totalItems,
  pageSize,
  currentPage,
  onPageChange,
  className,
  showPageSize = false,
  pageSizeOptions = [10, 25, 50, 100],
  showTotal = true,
  showFirstLast = true,
  maxPageButtons = 5,
}: PaginationProps) {
  const totalPages = Math.ceil(totalItems / pageSize);

  if (totalPages <= 1) return null;

  const pages = getPageNumbers(currentPage, totalPages, maxPageButtons);

  return (
    <nav
      className="flex flex-col sm:flex-row items-center justify-between gap-3"
      aria-label="Pagination"
    >
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3 w-full sm:w-auto">
        {showTotal && (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <span>
              Showing {Math.min((currentPage - 1) * pageSize + 1, totalItems)} to{" "}
              {Math.min(currentPage * pageSize, totalItems)} of{" "}
              {totalItems} results
            </span>
          </div>
        )}

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => onPageChange(1)}
            disabled={currentPage === 1}
            aria-label="First page"
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={() => onPageChange(currentPage - 1)}
            disabled={currentPage === 1}
            aria-label="Previous page"
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>

          <div className="flex items-center gap-1">
            {pages.map((page, index) =>
              page === "ellipsis" ? (
                <span key={`ellipsis-${index}`} className="px-2 text-muted-foreground">
                  …
                </span>
              ) : (
                <Button
                  key={page}
                  variant={page === currentPage ? "default" : "outline"}
                  size="sm"
                  onClick={() => onPageChange(page)}
                  aria-current={page === currentPage ? "page" : undefined}
                  aria-label={`Page ${page}`}
                >
                  {page}
                </Button>
              )
            )}
          </div>

          <Button
            variant="outline"
            size="sm"
            onClick={() => onPageChange(currentPage + 1)}
            disabled={currentPage === totalPages}
            aria-label="Next page"
          >
            <ChevronRight className="h-4 w-4" />
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={() => onPageChange(totalPages)}
            disabled={currentPage === totalPages}
            aria-label="Last page"
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </nav>
  );
}

function getPageNumbers(currentPage: number, totalPages: number, maxPageButtons: number): (number | "ellipsis")[] {
  const pages: (number | "ellipsis")[] = [];
  const half = Math.floor(maxPageButtons / 2);

  let start = Math.max(1, currentPage - half);
  let end = Math.min(totalPages, start + maxPageButtons - 1);

  if (end - start + 1 < maxPageButtons) {
    start = Math.max(1, end - maxPageButtons + 1);
  }

  for (let i = 1; i <= totalPages; i++) {
    if (i === 1 || i === totalPages || (i >= start && i <= end)) {
      if (pages.length > 0 && pages[pages.length - 1] === "ellipsis" && i !== totalPages) continue;
      pages.push(i);
    } else if (pages[pages.length - 1] !== "ellipsis") {
      pages.push("ellipsis");
    }
  }

  return pages;
}

export interface PaginationItemProps {
  page: number;
  currentPage: number;
  onPageChange: (page: number) => void;
  disabled?: boolean;
}

export function PaginationItem({ page, currentPage, onPageChange, disabled }: PaginationItemProps) {
  return (
    <button
      onClick={() => !disabled && onPageChange(page)}
      disabled={disabled}
      className={cn(
        "relative inline-flex items-center justify-center h-8 w-8 min-w-[2rem] rounded-md border border-border bg-background text-sm font-medium",
        "hover:bg-muted hover:text-foreground",
        "focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2",
        "disabled:opacity-50 disabled:pointer-events-none",
        "aria-current=page:bg-primary aria-current=page:text-primary-foreground",
        "aria-current=page:border-primary"
      )}
      aria-current={page === currentPage ? "page" : undefined}
      aria-label={`Page ${page}`}
    >
      {page}
    </button>
  );
}