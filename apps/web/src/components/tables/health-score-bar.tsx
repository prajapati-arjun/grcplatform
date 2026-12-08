"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

interface HealthScoreBarProps {
  score: number;
  showLabel?: boolean;
  showValue?: boolean;
  size?: "sm" | "default" | "lg";
  className?: string;
  labelClassName?: string;
}

function getScoreColor(score: number): string {
  if (score >= 71) return "bg-green-500";
  if (score >= 41) return "bg-yellow-400";
  return "bg-red-500";
}

function getScoreTextColor(score: number): string {
  if (score >= 71) return "text-green-700 dark:text-green-400";
  if (score >= 41) return "text-yellow-700 dark:text-yellow-400";
  return "text-red-700 dark:text-red-400";
}

function getScoreLabel(score: number): string {
  if (score >= 80) return "Excellent";
  if (score >= 71) return "Good";
  if (score >= 60) return "Fair";
  if (score >= 41) return "Needs Attention";
  if (score >= 21) return "Poor";
  return "Critical";
}

const SIZE_CONFIG = {
  sm: { track: "h-1.5", text: "text-xs", minWidth: "min-w-[80px]" },
  default: { track: "h-2.5", text: "text-sm", minWidth: "min-w-[100px]" },
  lg: { track: "h-4", text: "text-base", minWidth: "min-w-[120px]" },
};

function HealthScoreBar({
  score,
  showLabel = false,
  showValue = true,
  size = "default",
  className,
  labelClassName,
}: HealthScoreBarProps) {
  const clampedScore = Math.min(Math.max(score, 0), 100);
  const barColor = getScoreColor(clampedScore);
  const textColor = getScoreTextColor(clampedScore);
  const { track, text, minWidth } = SIZE_CONFIG[size];

  return (
    <div
      className={cn("flex items-center gap-2", minWidth, className)}
      role="meter"
      aria-valuenow={clampedScore}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={`Health score: ${clampedScore} out of 100 — ${getScoreLabel(clampedScore)}`}
    >
      {/* Track */}
      <div
        className={cn(
          "flex-1 overflow-hidden rounded-full bg-primary/10",
          track
        )}
      >
        <div
          className={cn(
            "h-full rounded-full transition-all duration-500 ease-out",
            barColor
          )}
          style={{ width: `${clampedScore}%` }}
        />
      </div>

      {/* Score value */}
      {showValue && (
        <span
          className={cn("shrink-0 font-semibold tabular-nums", text, textColor, labelClassName)}
        >
          {clampedScore}
        </span>
      )}

      {/* Label */}
      {showLabel && (
        <span
          className={cn("shrink-0 text-muted-foreground", text, labelClassName)}
        >
          {getScoreLabel(clampedScore)}
        </span>
      )}
    </div>
  );
}

export { HealthScoreBar, getScoreColor, getScoreLabel };
