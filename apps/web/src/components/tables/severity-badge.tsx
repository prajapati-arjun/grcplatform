"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

export type SeverityLevel = "CRITICAL" | "HIGH" | "MEDIUM" | "LOW" | "INFO" | "critical" | "high" | "medium" | "low" | "info";

const SEVERITY_CONFIG: Record<
  string,
  {
    label: string;
    className: string;
    dotClassName: string;
    pulsing: boolean;
  }
> = {
  CRITICAL: {
    label: "Critical",
    className:
      "bg-red-100 text-red-800 border-red-300 dark:bg-red-900/40 dark:text-red-300 dark:border-red-700",
    dotClassName: "bg-red-600 dark:bg-red-400",
    pulsing: true,
  },
  HIGH: {
    label: "High",
    className:
      "bg-orange-100 text-orange-800 border-orange-300 dark:bg-orange-900/40 dark:text-orange-300 dark:border-orange-700",
    dotClassName: "bg-orange-500 dark:bg-orange-400",
    pulsing: false,
  },
  MEDIUM: {
    label: "Medium",
    className:
      "bg-yellow-100 text-yellow-800 border-yellow-300 dark:bg-yellow-900/40 dark:text-yellow-300 dark:border-yellow-700",
    dotClassName: "bg-yellow-500 dark:bg-yellow-400",
    pulsing: false,
  },
  LOW: {
    label: "Low",
    className:
      "bg-green-100 text-green-800 border-green-300 dark:bg-green-900/40 dark:text-green-300 dark:border-green-700",
    dotClassName: "bg-green-500 dark:bg-green-400",
    pulsing: false,
  },
  INFO: {
    label: "Info",
    className:
      "bg-blue-100 text-blue-800 border-blue-300 dark:bg-blue-900/40 dark:text-blue-300 dark:border-blue-700",
    dotClassName: "bg-blue-500 dark:bg-blue-400",
    pulsing: false,
  },
};

// Add lowercase variants
["critical", "high", "medium", "low", "info"].forEach((key) => {
  SEVERITY_CONFIG[key] = SEVERITY_CONFIG[key.toUpperCase()];
});

interface SeverityBadgeProps {
  severity: SeverityLevel | string;
  showDot?: boolean;
  showLabel?: boolean;
  className?: string;
  size?: "sm" | "default" | "lg";
}

function SeverityBadge({
  severity,
  showDot = true,
  showLabel = true,
  className,
  size = "default",
}: SeverityBadgeProps) {
  const normalizedKey = severity?.toString().toUpperCase();
  const config = SEVERITY_CONFIG[normalizedKey] ?? {
    label: severity,
    className:
      "bg-gray-100 text-gray-700 border-gray-200 dark:bg-gray-800/50 dark:text-gray-400",
    dotClassName: "bg-gray-400",
    pulsing: false,
  };

  const sizeClasses = {
    sm: "px-1.5 py-0.5 text-[10px]",
    default: "px-2.5 py-0.5 text-xs",
    lg: "px-3 py-1 text-sm",
  };

  const dotSizes = {
    sm: "h-1.5 w-1.5",
    default: "h-2 w-2",
    lg: "h-2.5 w-2.5",
  };

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border font-semibold",
        sizeClasses[size],
        config.className,
        className
      )}
      aria-label={`Severity: ${config.label}`}
    >
      {showDot && (
        <span className="relative inline-flex shrink-0" aria-hidden="true">
          {config.pulsing && (
            <span
              className={cn(
                "absolute inline-flex rounded-full opacity-75 animate-ping",
                dotSizes[size],
                config.dotClassName
              )}
            />
          )}
          <span
            className={cn(
              "relative inline-flex rounded-full",
              dotSizes[size],
              config.dotClassName
            )}
          />
        </span>
      )}
      {showLabel && config.label}
    </span>
  );
}

export { SeverityBadge };
