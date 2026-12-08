"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

export type EntityStatus =
  | "ACTIVE"
  | "DRAFT"
  | "IN_REVIEW"
  | "APPROVED"
  | "REJECTED"
  | "ARCHIVED"
  | "EXPIRED"
  | "PENDING"
  | "CANCELLED"
  | "DEPRECATED"
  | string;

const STATUS_CONFIG: Record<
  string,
  { label: string; className: string; dot: string }
> = {
  ACTIVE: {
    label: "Active",
    className:
      "bg-green-100 text-green-800 border-green-200 dark:bg-green-900/30 dark:text-green-400 dark:border-green-800",
    dot: "bg-green-500",
  },
  DRAFT: {
    label: "Draft",
    className:
      "bg-gray-100 text-gray-700 border-gray-200 dark:bg-gray-800/50 dark:text-gray-400 dark:border-gray-700",
    dot: "bg-gray-400",
  },
  IN_REVIEW: {
    label: "In Review",
    className:
      "bg-blue-100 text-blue-800 border-blue-200 dark:bg-blue-900/30 dark:text-blue-400 dark:border-blue-800",
    dot: "bg-blue-500",
  },
  APPROVED: {
    label: "Approved",
    className:
      "bg-green-100 text-green-800 border-green-200 dark:bg-green-900/30 dark:text-green-400 dark:border-green-800",
    dot: "bg-green-500",
  },
  REJECTED: {
    label: "Rejected",
    className:
      "bg-red-100 text-red-800 border-red-200 dark:bg-red-900/30 dark:text-red-400 dark:border-red-800",
    dot: "bg-red-500",
  },
  ARCHIVED: {
    label: "Archived",
    className:
      "bg-gray-100 text-gray-500 border-gray-200 dark:bg-gray-800/50 dark:text-gray-500 dark:border-gray-700",
    dot: "bg-gray-400",
  },
  EXPIRED: {
    label: "Expired",
    className:
      "bg-orange-100 text-orange-800 border-orange-200 dark:bg-orange-900/30 dark:text-orange-400 dark:border-orange-800",
    dot: "bg-orange-500",
  },
  PENDING: {
    label: "Pending",
    className:
      "bg-yellow-100 text-yellow-800 border-yellow-200 dark:bg-yellow-900/30 dark:text-yellow-400 dark:border-yellow-800",
    dot: "bg-yellow-500",
  },
  CANCELLED: {
    label: "Cancelled",
    className:
      "bg-gray-100 text-gray-500 border-gray-200 dark:bg-gray-800/50 dark:text-gray-500 dark:border-gray-700",
    dot: "bg-gray-400",
  },
  DEPRECATED: {
    label: "Deprecated",
    className:
      "bg-gray-100 text-gray-500 border-gray-200 dark:bg-gray-800/50 dark:text-gray-500 dark:border-gray-700",
    dot: "bg-gray-400",
  },
  // Lowercase variants
  active: {
    label: "Active",
    className:
      "bg-green-100 text-green-800 border-green-200 dark:bg-green-900/30 dark:text-green-400 dark:border-green-800",
    dot: "bg-green-500",
  },
  draft: {
    label: "Draft",
    className:
      "bg-gray-100 text-gray-700 border-gray-200 dark:bg-gray-800/50 dark:text-gray-400 dark:border-gray-700",
    dot: "bg-gray-400",
  },
  in_review: {
    label: "In Review",
    className:
      "bg-blue-100 text-blue-800 border-blue-200 dark:bg-blue-900/30 dark:text-blue-400 dark:border-blue-800",
    dot: "bg-blue-500",
  },
  approved: {
    label: "Approved",
    className:
      "bg-green-100 text-green-800 border-green-200 dark:bg-green-900/30 dark:text-green-400 dark:border-green-800",
    dot: "bg-green-500",
  },
  rejected: {
    label: "Rejected",
    className:
      "bg-red-100 text-red-800 border-red-200 dark:bg-red-900/30 dark:text-red-400 dark:border-red-800",
    dot: "bg-red-500",
  },
  archived: {
    label: "Archived",
    className:
      "bg-gray-100 text-gray-500 border-gray-200 dark:bg-gray-800/50 dark:text-gray-500 dark:border-gray-700",
    dot: "bg-gray-400",
  },
  expired: {
    label: "Expired",
    className:
      "bg-orange-100 text-orange-800 border-orange-200 dark:bg-orange-900/30 dark:text-orange-400 dark:border-orange-800",
    dot: "bg-orange-500",
  },
};

const DEFAULT_CONFIG = {
  label: "",
  className:
    "bg-gray-100 text-gray-700 border-gray-200 dark:bg-gray-800/50 dark:text-gray-400 dark:border-gray-700",
  dot: "bg-gray-400",
};

interface StatusBadgeProps {
  status: EntityStatus;
  showDot?: boolean;
  className?: string;
  size?: "sm" | "default";
}

function StatusBadge({
  status,
  showDot = true,
  className,
  size = "default",
}: StatusBadgeProps) {
  const config = STATUS_CONFIG[status] ?? {
    ...DEFAULT_CONFIG,
    label: status
      .replace(/_/g, " ")
      .toLowerCase()
      .replace(/\b\w/g, (c) => c.toUpperCase()),
  };

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border font-medium",
        size === "sm" ? "px-2 py-0.5 text-[11px]" : "px-2.5 py-0.5 text-xs",
        config.className,
        className
      )}
      aria-label={`Status: ${config.label}`}
    >
      {showDot && (
        <span
          className={cn("inline-block h-1.5 w-1.5 rounded-full shrink-0", config.dot)}
          aria-hidden="true"
        />
      )}
      {config.label}
    </span>
  );
}

export { StatusBadge };
