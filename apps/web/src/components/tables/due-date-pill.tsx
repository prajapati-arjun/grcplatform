"use client";

import * as React from "react";
import { AlertTriangle, Clock, Calendar } from "lucide-react";
import { cn } from "@/lib/utils";
import { getDaysUntil, formatDate } from "@/lib/utils";

interface DueDatePillProps {
  date: string | Date | null | undefined;
  showIcon?: boolean;
  className?: string;
  size?: "sm" | "default";
}

type DateStatus = "overdue" | "due-soon" | "upcoming" | "none";

function getDueDateStatus(date: string | Date | null | undefined): DateStatus {
  if (!date) return "none";
  const days = getDaysUntil(date);
  if (days < 0) return "overdue";
  if (days <= 7) return "due-soon";
  return "upcoming";
}

function getRelativeLabel(date: string | Date): string {
  const days = getDaysUntil(date);
  if (days < 0) {
    const abs = Math.abs(days);
    if (abs === 1) return "1 day overdue";
    if (abs < 7) return `${abs} days overdue`;
    if (abs < 30) return `${Math.floor(abs / 7)}w overdue`;
    return `${Math.floor(abs / 30)}mo overdue`;
  }
  if (days === 0) return "Due today";
  if (days === 1) return "Due tomorrow";
  if (days <= 7) return `${days}d left`;
  if (days <= 30) return `${Math.ceil(days / 7)}w left`;
  return formatDate(date);
}

const STATUS_STYLES: Record<DateStatus, { className: string; icon: React.ReactNode }> = {
  overdue: {
    className:
      "bg-red-100 text-red-800 border-red-200 dark:bg-red-900/30 dark:text-red-400 dark:border-red-800",
    icon: <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />,
  },
  "due-soon": {
    className:
      "bg-yellow-100 text-yellow-800 border-yellow-200 dark:bg-yellow-900/30 dark:text-yellow-400 dark:border-yellow-800",
    icon: <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />,
  },
  upcoming: {
    className:
      "bg-gray-100 text-gray-700 border-gray-200 dark:bg-gray-800/50 dark:text-gray-400 dark:border-gray-700",
    icon: <Calendar className="h-3 w-3 shrink-0" aria-hidden="true" />,
  },
  none: {
    className: "bg-gray-100 text-gray-500 border-gray-200",
    icon: null,
  },
};

function DueDatePill({
  date,
  showIcon = true,
  className,
  size = "default",
}: DueDatePillProps) {
  if (!date) {
    return (
      <span className={cn("text-xs text-muted-foreground", className)}>—</span>
    );
  }

  const status = getDueDateStatus(date);
  const label = getRelativeLabel(date);
  const { className: statusClass, icon } = STATUS_STYLES[status];

  const sizeClass =
    size === "sm" ? "px-1.5 py-0.5 text-[10px]" : "px-2.5 py-0.5 text-xs";

  return (
    <time
      dateTime={
        typeof date === "string" ? date : date.toISOString()
      }
      title={`Due: ${formatDate(date)}`}
      className={cn(
        "inline-flex items-center gap-1 rounded-full border font-medium",
        sizeClass,
        statusClass,
        className
      )}
      aria-label={`Due date: ${label}`}
    >
      {showIcon && icon}
      {label}
    </time>
  );
}

export { DueDatePill };
export type { DueDatePillProps };
