"use client";

import * as React from "react";
import { TrendingUp, TrendingDown, Minus } from "lucide-react";
import { cn } from "@/lib/utils";

interface SparklinePoint {
  value: number;
}

interface KpiCardProps {
  title: string;
  value: string | number;
  change?: {
    value: number;
    direction?: "up" | "down" | "neutral";
    label?: string;
    // Whether UP is positive (default true). Set false for e.g. "open risks" where up = bad
    positiveIsUp?: boolean;
  };
  icon?: React.ReactNode;
  iconBgClassName?: string;
  sparkline?: SparklinePoint[];
  loading?: boolean;
  description?: string;
  className?: string;
  onClick?: () => void;
}

function MiniSparkline({
  data,
  color = "#3b82f6",
}: {
  data: SparklinePoint[];
  color?: string;
}) {
  if (data.length < 2) return null;
  const values = data.map((d) => d.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;
  const w = 80;
  const h = 28;
  const points = data.map((d, i) => {
    const x = (i / (data.length - 1)) * w;
    const y = h - ((d.value - min) / range) * h;
    return `${x},${y}`;
  });

  return (
    <svg
      width={w}
      height={h}
      viewBox={`0 0 ${w} ${h}`}
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <polyline
        points={points.join(" ")}
        stroke={color}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
      {/* Fill area */}
      <polygon
        points={`0,${h} ${points.join(" ")} ${w},${h}`}
        fill={color}
        fillOpacity="0.1"
      />
    </svg>
  );
}

function KpiCard({
  title,
  value,
  change,
  icon,
  iconBgClassName,
  sparkline,
  loading = false,
  description,
  className,
  onClick,
}: KpiCardProps) {
  const getChangeColor = () => {
    if (!change || change.direction === "neutral") return "text-muted-foreground";
    const positiveIsUp = change.positiveIsUp !== false;
    const isPositive = change.direction === "up";
    const isGood = positiveIsUp ? isPositive : !isPositive;
    return isGood ? "text-green-600 dark:text-green-400" : "text-red-600 dark:text-red-400";
  };

  const getChangeBg = () => {
    if (!change || change.direction === "neutral") return "bg-muted";
    const positiveIsUp = change.positiveIsUp !== false;
    const isPositive = change.direction === "up";
    const isGood = positiveIsUp ? isPositive : !isPositive;
    return isGood
      ? "bg-green-100 dark:bg-green-900/30"
      : "bg-red-100 dark:bg-red-900/30";
  };

  const TrendIcon = !change
    ? null
    : change.direction === "up"
      ? TrendingUp
      : change.direction === "down"
        ? TrendingDown
        : Minus;

  if (loading) {
    return (
      <div className={cn("rounded-xl border bg-card p-5 shadow", className)}>
        <div className="space-y-3 animate-pulse">
          <div className="h-4 w-1/2 rounded bg-primary/10" />
          <div className="h-8 w-2/3 rounded bg-primary/10" />
          <div className="h-3 w-1/3 rounded bg-primary/10" />
        </div>
      </div>
    );
  }

  return (
    <div
      className={cn(
        "rounded-xl border bg-card p-5 text-card-foreground shadow",
        onClick && "cursor-pointer transition-shadow hover:shadow-md",
        className
      )}
      onClick={onClick}
      role={onClick ? "button" : undefined}
      tabIndex={onClick ? 0 : undefined}
      onKeyDown={onClick ? (e) => e.key === "Enter" && onClick() : undefined}
    >
      {/* Header row */}
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm font-medium text-muted-foreground">{title}</p>
        {icon && (
          <div
            className={cn(
              "flex h-9 w-9 shrink-0 items-center justify-center rounded-lg",
              iconBgClassName ?? "bg-primary/10 text-primary"
            )}
            aria-hidden="true"
          >
            {icon}
          </div>
        )}
      </div>

      {/* Value + Sparkline row */}
      <div className="mt-3 flex items-end justify-between gap-2">
        <p className="text-3xl font-bold tracking-tight text-foreground leading-none">
          {value}
        </p>
        {sparkline && sparkline.length > 1 && (
          <MiniSparkline data={sparkline} />
        )}
      </div>

      {/* Change badge */}
      {change && (
        <div className="mt-3 flex items-center gap-2">
          <span
            className={cn(
              "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold",
              getChangeBg(),
              getChangeColor()
            )}
          >
            {TrendIcon && <TrendIcon className="h-3 w-3" aria-hidden="true" />}
            {change.value > 0 ? "+" : ""}
            {change.value}%
          </span>
          {change.label && (
            <span className="text-xs text-muted-foreground">{change.label}</span>
          )}
        </div>
      )}

      {description && (
        <p className="mt-2 text-xs text-muted-foreground">{description}</p>
      )}
    </div>
  );
}

export { KpiCard };
export type { KpiCardProps, SparklinePoint };
