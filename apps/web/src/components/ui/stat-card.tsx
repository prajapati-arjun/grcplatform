"use client";

import * as React from "react";
import { TrendingUp, TrendingDown, Minus } from "lucide-react";
import { cn } from "@/lib/utils";

interface StatCardProps {
  label: string;
  value: string | number;
  trend?: {
    value: number;
    direction?: "up" | "down" | "neutral";
    label?: string;
    positiveIsGood?: boolean;
  };
  icon?: React.ReactNode;
  iconClassName?: string;
  className?: string;
  description?: string;
}

function StatCard({
  label,
  value,
  trend,
  icon,
  iconClassName,
  className,
  description,
}: StatCardProps) {
  const getTrendColor = () => {
    if (!trend) return "";
    const isPositive = trend.direction === "up";
    const isGood = trend.positiveIsGood !== false ? isPositive : !isPositive;

    if (trend.direction === "neutral") return "text-slate-500";
    return isGood ? "text-green-600 dark:text-green-400" : "text-red-600 dark:text-red-400";
  };

  const TrendIcon = trend?.direction === "up"
    ? TrendingUp
    : trend?.direction === "down"
      ? TrendingDown
      : Minus;

  return (
    <div
      className={cn(
        "rounded-xl border p-3.5 sm:p-5 shadow-sm",
        className
      )}
      style={{
        backgroundColor: 'var(--theme-card-bg)',
        borderColor: 'var(--theme-card-border)',
        color: 'var(--theme-text)',
      }}
    >
      <div className="flex items-start justify-between gap-2 sm:gap-3">
        <div className="flex-1 min-w-0">
          <p className="text-xs sm:text-sm font-medium truncate" style={{ color: 'var(--theme-text-muted)' }}>
            {label}
          </p>
          <p className="mt-1.5 sm:mt-2 text-2xl sm:text-3xl font-bold tracking-tight" style={{ color: 'var(--theme-text-heading)' }}>
            {value}
          </p>
          {description && (
            <p className="mt-1 text-[10px] sm:text-xs" style={{ color: 'var(--theme-text-muted)' }}>{description}</p>
          )}
          {trend && (
            <div className={cn("mt-2 flex items-center gap-1 text-xs font-medium", getTrendColor())}>
              <TrendIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>
                {trend.value > 0 ? "+" : ""}
                {trend.value}%
                {trend.label && (
                  <span className="ml-1 text-slate-500 font-normal">
                    {trend.label}
                  </span>
                )}
              </span>
            </div>
          )}
        </div>

        {icon && (
          <div
            className={cn(
              "flex h-8 w-8 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-lg",
              iconClassName ?? "bg-slate-100 dark:bg-slate-800"
            )}
            aria-hidden="true"
          >
            {icon}
          </div>
        )}
      </div>
    </div>
  );
}

export { StatCard };
export type { StatCardProps };
