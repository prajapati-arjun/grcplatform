"use client";

import * as React from "react";
import {
  ChevronDown,
  ChevronUp,
  ChevronsUpDown,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

// ── Types ──────────────────────────────────────────────────────────────────

export type SortDirection = "asc" | "desc" | null;

export interface ColumnDef<TData> {
  id: string;
  header: React.ReactNode;
  cell: (row: TData, index: number) => React.ReactNode;
  sortable?: boolean;
  className?: string;
  headerClassName?: string;
  minWidth?: number;
  width?: number | string;
}

export interface SortState {
  columnId: string;
  direction: SortDirection;
}

export interface PaginationState {
  page: number;
  pageSize: number;
  total: number;
}

export interface DataTableProps<TData> {
  columns: ColumnDef<TData>[];
  data: TData[];
  keyExtractor: (row: TData) => string;
  // Sorting
  sort?: SortState;
  onSortChange?: (sort: SortState) => void;
  // Pagination
  pagination?: PaginationState;
  onPaginationChange?: (page: number, pageSize: number) => void;
  pageSizeOptions?: number[];
  // Selection
  selectable?: boolean;
  selectedIds?: Set<string>;
  onSelectionChange?: (ids: Set<string>) => void;
  // States
  isLoading?: boolean;
  emptyState?: React.ReactNode;
  // Bulk actions
  bulkActions?: React.ReactNode;
  // Styling
  className?: string;
  tableClassName?: string;
  stickyHeader?: boolean;
  striped?: boolean;
  compact?: boolean;
  // Row click
  onRowClick?: (row: TData) => void;
}

// ── Sort Icon ──────────────────────────────────────────────────────────────

function SortIcon({ direction }: { direction: SortDirection }) {
  if (direction === "asc") return <ChevronUp className="h-3.5 w-3.5 ml-1 shrink-0" />;
  if (direction === "desc") return <ChevronDown className="h-3.5 w-3.5 ml-1 shrink-0" />;
  return <ChevronsUpDown className="h-3.5 w-3.5 ml-1 shrink-0 opacity-40" />;
}

// ── Data Table ─────────────────────────────────────────────────────────────

export function DataTable<TData>({
  columns,
  data,
  keyExtractor,
  sort,
  onSortChange,
  pagination,
  onPaginationChange,
  pageSizeOptions = [10, 25, 50, 100],
  selectable = false,
  selectedIds = new Set(),
  onSelectionChange,
  isLoading = false,
  emptyState,
  bulkActions,
  className,
  tableClassName,
  stickyHeader = false,
  striped = false,
  compact = false,
  onRowClick,
}: DataTableProps<TData>) {
  // Select all / none for current page
  const allCurrentIds = data.map(keyExtractor);
  const allSelected =
    allCurrentIds.length > 0 && allCurrentIds.every((id) => selectedIds.has(id));
  const someSelected = allCurrentIds.some((id) => selectedIds.has(id)) && !allSelected;

  function handleSelectAll() {
    if (!onSelectionChange) return;
    if (allSelected) {
      const next = new Set(selectedIds);
      allCurrentIds.forEach((id) => next.delete(id));
      onSelectionChange(next);
    } else {
      const next = new Set(selectedIds);
      allCurrentIds.forEach((id) => next.add(id));
      onSelectionChange(next);
    }
  }

  function handleSelectRow(id: string) {
    if (!onSelectionChange) return;
    const next = new Set(selectedIds);
    if (next.has(id)) {
      next.delete(id);
    } else {
      next.add(id);
    }
    onSelectionChange(next);
  }

  function handleSort(columnId: string) {
    if (!onSortChange) return;
    if (sort?.columnId === columnId) {
      if (sort.direction === "asc") {
        onSortChange({ columnId, direction: "desc" });
      } else if (sort.direction === "desc") {
        onSortChange({ columnId, direction: null });
      } else {
        onSortChange({ columnId, direction: "asc" });
      }
    } else {
      onSortChange({ columnId, direction: "asc" });
    }
  }

  const cellPadding = compact ? "px-3 py-2" : "px-4 py-3";
  const hasSelection = selectable && selectedIds.size > 0;

  // ── Mobile card derivation ─────────────────────────────────────
  // Every consumer of DataTable only defines `columns`, so the card
  // view is derived from the same column defs rather than requiring
  // a second per-page render function. The "actions" column (icon
  // buttons that assume table density) is pulled out and rendered as
  // a footer row instead of a cramped label/value pair; the id/code
  // column and the title/name column become the card's compact
  // header, everything else becomes a label/value list.
  const actionsCol = columns.find((c) => c.id === "actions");
  const bodyCols = columns.filter((c) => c.id !== "actions");
  const idCol = bodyCols.find((c) => c.id === "id" || c.id === "code");
  const titleCol =
    bodyCols.find((c) => c.id === "title" || c.id === "name") ??
    bodyCols.find((c) => c !== idCol) ??
    bodyCols[0];
  const detailCols = bodyCols.filter((c) => c !== idCol && c !== titleCol);

  // Pagination info
  const totalPages = pagination
    ? Math.ceil(pagination.total / pagination.pageSize)
    : 1;
  const startRecord = pagination
    ? (pagination.page - 1) * pagination.pageSize + 1
    : 1;
  const endRecord = pagination
    ? Math.min(pagination.page * pagination.pageSize, pagination.total)
    : data.length;

  return (
    <div className={cn("flex flex-col gap-0", className)}>
      {/* Bulk action bar */}
      {hasSelection && bulkActions && (
        <div className="flex items-center gap-3 rounded-t-lg border border-b-0 border-indigo-200 bg-indigo-50/50 dark:bg-indigo-500/10 dark:border-slate-700 px-4 py-2">
          <span className="text-sm font-medium text-indigo-600 dark:text-indigo-400">
            {selectedIds.size} selected
          </span>
          <div className="flex items-center gap-2 ml-2">{bulkActions}</div>
          <button
            className="ml-auto text-xs text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 underline"
            onClick={() => onSelectionChange?.(new Set())}
          >
            Deselect all
          </button>
        </div>
      )}

      {/* Mobile cards — below md, replaces the table entirely so rows
          don't render as a horizontally-clipped desktop table on a
          phone-width screen. */}
      <div className="flex flex-col gap-2.5 md:hidden">
        {isLoading ? (
          Array.from({ length: 3 }).map((_, i) => (
            <div key={`card-skeleton-${i}`} className="mobile-card space-y-2.5">
              <Skeleton className="h-4 w-2/3" />
              <Skeleton className="h-3 w-1/3" />
            </div>
          ))
        ) : data.length === 0 ? (
          <div className="rounded-lg border border-slate-200 dark:border-slate-700 py-16 text-center">
            {emptyState ?? (
              <div className="text-slate-500 dark:text-slate-400 text-sm">
                No results found.
              </div>
            )}
          </div>
        ) : (
          data.map((row, index) => {
            const id = keyExtractor(row);
            const isSelected = selectedIds.has(id);
            return (
              <div
                key={id}
                className={cn(
                  "mobile-card",
                  isSelected && "ring-2 ring-indigo-400",
                  onRowClick && "cursor-pointer"
                )}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1 space-y-1">
                    {idCol && <div>{idCol.cell(row, index)}</div>}
                    {titleCol && <div>{titleCol.cell(row, index)}</div>}
                  </div>
                  {selectable && (
                    <div
                      className="flex-shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <Checkbox
                        checked={isSelected}
                        onCheckedChange={() => handleSelectRow(id)}
                        aria-label={`Select row ${id}`}
                      />
                    </div>
                  )}
                </div>
                {detailCols.length > 0 && (
                  <div className="mt-2.5 space-y-1.5 border-t border-slate-100 pt-2.5 dark:border-slate-700/50">
                    {detailCols.map((col) => (
                      <div key={col.id} className="flex items-center justify-between gap-3 text-[12px]">
                        <span className="flex-shrink-0 text-slate-400 dark:text-slate-500">{col.header}</span>
                        <span className="min-w-0 text-right text-slate-700 dark:text-slate-300">{col.cell(row, index)}</span>
                      </div>
                    ))}
                  </div>
                )}
                {actionsCol && (
                  <div
                    className="mt-2.5 flex items-center justify-end gap-1 border-t border-slate-100 pt-2 dark:border-slate-700/50"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {actionsCol.cell(row, index)}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Desktop table — md and up */}
      <div className="hidden w-full overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-700 md:block">
        <table
          className={cn(
            "w-full caption-bottom text-sm border-collapse",
            tableClassName
          )}
        >
          <thead
            className={cn(
              "bg-slate-50/80 dark:bg-slate-800/80 [&_tr]:border-b [&_tr]:border-slate-200 dark:[&_tr]:border-slate-700",
              stickyHeader && "sticky top-0 z-10"
            )}
          >
            <tr>
              {selectable && (
                <th className={cn("w-10", cellPadding)}>
                  <Checkbox
                    checked={allSelected}
                    indeterminate={someSelected}
                    onCheckedChange={handleSelectAll}
                    aria-label="Select all rows"
                  />
                </th>
              )}
              {columns.map((col) => (
                <th
                  key={col.id}
                  className={cn(
                    "text-left font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap",
                    cellPadding,
                    col.headerClassName
                  )}
                  style={{
                    minWidth: col.minWidth,
                    width: col.width,
                  }}
                >
                  {col.sortable ? (
                    <button
                      className="flex items-center text-left font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 focus:outline-none focus-visible:ring-1 focus-visible:ring-indigo-500/20 rounded"
                      onClick={() => handleSort(col.id)}
                      aria-label={`Sort by ${col.id}`}
                    >
                      {col.header}
                      <SortIcon
                        direction={
                          sort?.columnId === col.id ? sort.direction : null
                        }
                      />
                    </button>
                  ) : (
                    col.header
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="[&_tr:last-child]:border-0">
            {isLoading ? (
              // Loading skeleton rows
              Array.from({ length: pagination?.pageSize ?? 5 }).map((_, i) => (
                <tr key={`skeleton-${i}`} className="border-b border-slate-100 dark:border-slate-700/50">
                  {selectable && (
                    <td className={cellPadding}>
                      <Skeleton className="h-4 w-4" />
                    </td>
                  )}
                  {columns.map((col, colIdx) => (
                    <td key={col.id} className={cn(cellPadding, col.className)}>
                      <Skeleton
                        className="h-4"
                        style={{ width: `${50 + ((i * columns.length + colIdx) * 13 % 50)}%` }}
                      />
                    </td>
                  ))}
                </tr>
              ))
            ) : data.length === 0 ? (
              // Empty state
              <tr>
                <td
                  colSpan={columns.length + (selectable ? 1 : 0)}
                  className="py-16 text-center"
                >
                  {emptyState ?? (
                    <div className="text-slate-500 dark:text-slate-400 text-sm">
                      No results found.
                    </div>
                  )}
                </td>
              </tr>
            ) : (
              // Data rows
              data.map((row, index) => {
                const id = keyExtractor(row);
                const isSelected = selectedIds.has(id);
                return (
                  <tr
                    key={id}
                    className={cn(
                      "border-b border-slate-100 dark:border-slate-700/50 transition-colors",
                      isSelected && "bg-indigo-50/50 dark:bg-indigo-500/10",
                      striped && index % 2 !== 0 && "bg-slate-50/40 dark:bg-slate-800/40",
                      onRowClick &&
                        "cursor-pointer hover:bg-slate-50/80 dark:hover:bg-slate-800/60",
                      !onRowClick && "hover:bg-slate-50/60 dark:hover:bg-slate-800/40"
                    )}
                    onClick={onRowClick ? () => onRowClick(row) : undefined}
                  >
                    {selectable && (
                      <td
                        className={cellPadding}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleSelectRow(id);
                        }}
                      >
                        <Checkbox
                          checked={isSelected}
                          onCheckedChange={() => handleSelectRow(id)}
                          aria-label={`Select row ${id}`}
                        />
                      </td>
                    )}
                    {columns.map((col) => (
                      <td
                        key={col.id}
                        className={cn(cellPadding, col.className)}
                      >
                        {col.cell(row, index)}
                      </td>
                    ))}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      {pagination && onPaginationChange && (
        <div className="flex flex-col gap-3 sm:flex-row items-center justify-between px-2 py-3 text-sm text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-slate-700 border-t-0 rounded-b-lg bg-slate-50/40 dark:bg-slate-800/40">
          <div className="flex items-center gap-2">
            <span>Rows per page</span>
            <Select
              value={String(pagination.pageSize)}
              onValueChange={(val) =>
                onPaginationChange(1, Number(val))
              }
            >
              <SelectTrigger className="h-8 w-[70px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {pageSizeOptions.map((size) => (
                  <SelectItem key={size} value={String(size)}>
                    {size}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex items-center gap-4">
            <span>
              {isLoading ? (
                <Skeleton className="h-4 w-24 inline-block" />
              ) : (
                `${startRecord}–${endRecord} of ${pagination.total}`
              )}
            </span>
            <div className="flex items-center gap-1">
              <Button
                variant="outline"
                size="icon"
                className="h-8 w-8"
                onClick={() => onPaginationChange(1, pagination.pageSize)}
                disabled={pagination.page <= 1 || isLoading}
                aria-label="First page"
              >
                <ChevronsLeft className="h-4 w-4" />
              </Button>
              <Button
                variant="outline"
                size="icon"
                className="h-8 w-8"
                onClick={() =>
                  onPaginationChange(pagination.page - 1, pagination.pageSize)
                }
                disabled={pagination.page <= 1 || isLoading}
                aria-label="Previous page"
              >
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <span className="min-w-[80px] text-center text-xs">
                Page {pagination.page} of {totalPages}
              </span>
              <Button
                variant="outline"
                size="icon"
                className="h-8 w-8"
                onClick={() =>
                  onPaginationChange(pagination.page + 1, pagination.pageSize)
                }
                disabled={pagination.page >= totalPages || isLoading}
                aria-label="Next page"
              >
                <ChevronRight className="h-4 w-4" />
              </Button>
              <Button
                variant="outline"
                size="icon"
                className="h-8 w-8"
                onClick={() =>
                  onPaginationChange(totalPages, pagination.pageSize)
                }
                disabled={pagination.page >= totalPages || isLoading}
                aria-label="Last page"
              >
                <ChevronsRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
