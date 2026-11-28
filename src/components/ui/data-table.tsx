"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { ChevronDown, ChevronUp, Search, ChevronLeft, ChevronRight } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";

export interface Column<T> {
  key: string;
  header: string;
  accessor: (row: T) => React.ReactNode;
  sortable?: boolean;
  filterable?: boolean;
  width?: string;
  align?: "left" | "center" | "right";
  render?: (value: React.ReactNode, row: T) => React.ReactNode;
}

export interface DataTableProps<T> {
  columns: Column<T>[];
  data: T[];
  keyAccessor: (row: T) => string;
  sortable?: boolean;
  filterable?: boolean;
  selectable?: boolean;
  onSelectionChange?: (selectedKeys: Set<string>) => void;
  searchPlaceholder?: string;
  searchValue?: string;
  onSearchChange?: (value: string) => void;
  pageSize?: number;
  currentPage?: number;
  totalItems?: number;
  onPageChange?: (page: number) => void;
  loading?: boolean;
  emptyMessage?: string;
  rowActions?: (row: T) => React.ReactNode;
  className?: string;
  striped?: boolean;
  hoverable?: boolean;
}

export function DataTable<T>({
  columns,
  data,
  keyAccessor,
  sortable = true,
  filterable = true,
  selectable = false,
  onSelectionChange,
  searchPlaceholder = "Search...",
  searchValue = "",
  onSearchChange,
  pageSize = 10,
  currentPage = 1,
  totalItems,
  onPageChange,
  loading = false,
  emptyMessage = "No data available",
  rowActions,
  className,
  striped = true,
  hoverable = true,
}: DataTableProps<T>) {
  const [sortConfig, setSortConfig] = React.useState<{ key: string; direction: "asc" | "desc" } | null>(null);
  const [selectedKeys, setSelectedKeys] = React.useState<Set<string>>(new Set());

  const handleSort = (key: string) => {
    if (!sortable) return;
    setSortConfig((prev) => {
      if (prev?.key === key && prev.direction === "asc") {
        return { key, direction: "desc" };
      }
      return { key, direction: "asc" };
    });
  };

  const handleSelectAll = (checked: boolean) => {
    if (checked) {
      const allKeys = new Set(data.map(keyAccessor));
      setSelectedKeys(allKeys);
      onSelectionChange?.(allKeys);
    } else {
      setSelectedKeys(new Set());
      onSelectionChange?.(new Set());
    }
  };

  const handleRowSelect = (key: string, checked: boolean) => {
    const newSelected = new Set(selectedKeys);
    if (checked) {
      newSelected.add(key);
    } else {
      newSelected.delete(key);
    }
    setSelectedKeys(newSelected);
    onSelectionChange?.(newSelected);
  };

  const isSelected = (key: string) => selectedKeys.has(key);
  const isAllSelected = data.length > 0 && data.every((row) => selectedKeys.has(keyAccessor(row)));
  const isIndeterminate = data.some((row) => selectedKeys.has(keyAccessor(row))) && !isAllSelected;

  const sortedData = React.useMemo(() => {
    if (!sortConfig) return data;
    const sortColumn = columns.find((c) => c.key === sortConfig?.key);
    if (!sortColumn) return data;
    return [...data].sort((a, b) => {
      const aVal = sortColumn.accessor(a);
      const bVal = sortColumn.accessor(b);
      if (aVal === bVal) return 0;
      const direction = sortConfig.direction === "asc" ? 1 : -1;
      if (aVal == null && bVal == null) return 0;
      if (aVal == null) return direction === 1 ? -1 : 1;
      if (bVal == null) return direction === 1 ? 1 : -1;
      return aVal > bVal ? direction : -direction;
    });
  }, [data, sortConfig, columns]);

  const paginatedData = React.useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return sortedData.slice(start, start + pageSize);
  }, [sortedData, currentPage, pageSize]);

  const totalPages = Math.ceil((totalItems ?? data.length) / pageSize);

  if (loading) {
    return (
      <div className="overflow-hidden rounded-lg border border-border bg-card">
        <div className="overflow-x-auto">
          <table className="w-full" role="grid" aria-busy="true">
            <thead>
              <tr className="border-b border-border bg-muted/50">
                {selectable && <th className="w-12 px-4 py-3"><Checkbox disabled /></th>}
                {columns.map((col) => (
                  <th
                    key={col.key}
                    className={cn(
                      "px-4 py-3 text-left text-xs font-semibold text-muted-foreground uppercase tracking-wider",
                      col.width && `w-[${col.width}]`,
                      col.align === "center" && "text-center",
                      col.align === "right" && "text-right"
                    )}
                    style={{ width: col.width }}
                  >
                    {col.header}
                  </th>
                ))}
                {rowActions && <th className="w-40 px-4 py-3 text-right text-xs font-semibold text-muted-foreground uppercase tracking-wider">Actions</th>}
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: 5 }).map((_, i) => (
                <tr key={i} className="animate-pulse border-b border-border">
                  {selectable && <td className="px-4 py-4"><Checkbox disabled /></td>}
                  {columns.map((col) => (
                    <td key={col.key} className="px-4 py-4">
                      <div className="h-4 w-3/4 bg-muted rounded animate-pulse" />
                    </td>
                  ))}
                  {rowActions && <td className="px-4 py-4 text-right"><div className="h-6 w-20 bg-muted rounded animate-pulse" /></td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  if (data.length === 0) {
    return (
      <div className="overflow-hidden rounded-lg border border-border bg-card">
        <div className="overflow-x-auto">
          <table className="w-full" role="grid">
            <thead>
              <tr className="border-b border-border bg-muted/50">
                {selectable && <th className="w-12 px-4 py-3"><Checkbox disabled /></th>}
                {columns.map((col) => (
                  <th
                    key={col.key}
                    className={cn(
                      "px-4 py-3 text-left text-xs font-semibold text-muted-foreground uppercase tracking-wider",
                      col.width && `w-[${col.width}]`,
                      col.align === "center" && "text-center",
                      col.align === "right" && "text-right"
                    )}
                    style={{ width: col.width }}
                  >
                    {col.header}
                  </th>
                ))}
                {rowActions && <th className="w-40 px-4 py-3 text-right text-xs font-semibold text-muted-foreground uppercase tracking-wider">Actions</th>}
              </tr>
            </thead>
            <tbody>
              <tr>
                <td colSpan={columns.length + (selectable ? 1 : 0) + (rowActions ? 1 : 0)} className="px-4 py-12 text-center text-muted-foreground">
                  {emptyMessage}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  const rows = paginatedData.map((row) => {
    const key = keyAccessor(row);
    return (
      <tr
        key={key}
        className={cn(
          "transition-colors",
          hoverable && "hover:bg-muted/50",
          striped && "even:bg-muted/30"
        )}
      >
        {selectable && (
          <td className="px-4 py-4">
            <Checkbox
              checked={isSelected(key)}
              onCheckedChange={(checked) => handleRowSelect(key, checked as boolean)}
              aria-label={`Select row ${key}`}
            />
          </td>
        )}
        {columns.map((col) => (
          <td
            key={col.key}
            className={cn(
              "px-4 py-4",
              col.align === "center" && "text-center",
              col.align === "right" && "text-right"
            )}
          >
            {col.render ? col.render(col.accessor(row), row) : col.accessor(row)}
          </td>
        ))}
        {rowActions && (
          <td className="px-4 py-4 text-right">
            {rowActions({ ...row, key })}
          </td>
        )}
      </tr>
    );
  });

  return (
    <div className={cn("overflow-hidden rounded-lg border border-border bg-card", className)}>
      <div className="overflow-x-auto">
        <table className="w-full" role="grid">
          <thead>
            <tr className="border-b border-border bg-muted/50">
              {selectable && (
                <th className="w-12 px-4 py-3">
                  <Checkbox
                    checked={isAllSelected}
                    onCheckedChange={handleSelectAll}
                    aria-label="Select all rows"
                  />
                </th>
              )}
              {columns.map((col) => (
                <th
                  key={col.key}
                  className={cn(
                    "px-4 py-3 text-left text-xs font-semibold text-muted-foreground uppercase tracking-wider",
                    col.width && `w-[${col.width}]`,
                    col.align === "center" && "text-center",
                    col.align === "right" && "text-right",
                    sortable && col.sortable && "cursor-pointer hover:text-foreground select-none"
                  )}
                  style={{ width: col.width }}
                  onClick={sortable && col.sortable ? () => handleSort(col.key) : undefined}
                  aria-sort={sortConfig?.key === col.key ? (sortConfig.direction === "asc" ? "ascending" : "descending") : "none"}
                  scope="col"
                >
                  <div className="flex items-center gap-2">
                    <span>{col.header}</span>
                    {sortable && col.sortable && sortConfig?.key === col.key && (
                      sortConfig.direction === "asc" ? (
                        <ChevronUp className="size-4 text-muted-foreground" />
                      ) : (
                        <ChevronDown className="size-4 text-muted-foreground" />
                      )
                    )}
                  </div>
                </th>
              ))}
              {rowActions && (
                <th className="w-40 px-4 py-3 text-right text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                  Actions
                </th>
              )}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows}
          </tbody>
        </table>
      </div>

      {(totalItems ?? data.length) > pageSize && (
        <div className="border-t border-border bg-muted/30 px-4 py-3 flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <span>
              Showing {(currentPage - 1) * pageSize + 1} to {Math.min(currentPage * pageSize, totalItems ?? data.length)} of {totalItems ?? data.length} results
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => onPageChange?.(1)}
              disabled={currentPage === 1}
              aria-label="First page"
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => onPageChange?.(currentPage - 1)}
              disabled={currentPage === 1}
              aria-label="Previous page"
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <span className="px-3 py-1 text-sm font-medium" aria-current="page">
              Page {currentPage} of {Math.ceil((totalItems ?? data.length) / pageSize)}
            </span>
            <Button
              variant="outline"
              size="sm"
              onClick={() => onPageChange?.(currentPage + 1)}
              disabled={currentPage >= Math.ceil((totalItems ?? data.length) / pageSize)}
              aria-label="Next page"
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => onPageChange?.(Math.ceil((totalItems ?? data.length) / pageSize))}
              disabled={currentPage >= Math.ceil((totalItems ?? data.length) / pageSize)}
              aria-label="Last page"
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

export interface Column<T> {
  key: string;
  header: string;
  accessor: (row: T) => React.ReactNode;
  sortable?: boolean;
  filterable?: boolean;
  width?: string;
  align?: "left" | "center" | "right";
  render?: (value: React.ReactNode, row: T) => React.ReactNode;
}