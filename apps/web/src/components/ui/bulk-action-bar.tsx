"use client";

import * as React from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

interface BulkActionBarProps {
  selectedCount: number;
  onDeselectAll: () => void;
  actions?: React.ReactNode;
  className?: string;
  label?: string;
  position?: "bottom" | "top";
}

function BulkActionBar({
  selectedCount,
  onDeselectAll,
  actions,
  className,
  label,
  position = "bottom",
}: BulkActionBarProps) {
  if (selectedCount === 0) return null;

  const positionClasses =
    position === "bottom"
      ? "fixed bottom-6 left-1/2 -translate-x-1/2 z-50"
      : "sticky top-0 z-40 w-full";

  return (
    <div
      className={cn(
        "flex items-center gap-3 rounded-lg border bg-background px-4 py-3 shadow-lg",
        "animate-in slide-in-from-bottom-4 duration-200",
        positionClasses,
        position === "bottom" && "w-auto max-w-[90vw]",
        className
      )}
      role="toolbar"
      aria-label="Bulk actions"
    >
      {/* Selection count */}
      <div className="flex items-center gap-2 shrink-0">
        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary text-[11px] font-bold text-primary-foreground">
          {selectedCount > 99 ? "99+" : selectedCount}
        </span>
        <span className="text-sm font-medium text-foreground whitespace-nowrap">
          {label ??
            `${selectedCount} item${selectedCount !== 1 ? "s" : ""} selected`}
        </span>
      </div>

      {/* Divider */}
      <div className="h-5 w-px bg-border shrink-0" aria-hidden="true" />

      {/* Action buttons */}
      {actions && (
        <div className="flex items-center gap-2 flex-wrap">{actions}</div>
      )}

      {/* Deselect all */}
      <Button
        variant="ghost"
        size="sm"
        onClick={onDeselectAll}
        className="ml-auto h-8 gap-1.5 text-muted-foreground hover:text-foreground shrink-0"
        aria-label="Deselect all"
      >
        <X className="h-3.5 w-3.5" />
        <span className="hidden sm:inline">Deselect all</span>
      </Button>
    </div>
  );
}

export { BulkActionBar };
export type { BulkActionBarProps };
