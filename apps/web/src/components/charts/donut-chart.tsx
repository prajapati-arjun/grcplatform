"use client";

import * as React from "react";
import ReactECharts from "echarts-for-react";
import { cn } from "@/lib/utils";

export interface DonutChartDataItem {
  name: string;
  value: number;
  color?: string;
}

interface DonutChartProps {
  data: DonutChartDataItem[];
  title?: string;
  subtitle?: string;
  centerLabel?: string;
  centerValue?: string | number;
  height?: number;
  showLegend?: boolean;
  legendPosition?: "bottom" | "right";
  className?: string;
  loading?: boolean;
  colors?: string[];
  radius?: [string, string];
  onClick?: (item: DonutChartDataItem) => void;
}

const DEFAULT_COLORS = [
  "#3b82f6",
  "#8b5cf6",
  "#10b981",
  "#f59e0b",
  "#ef4444",
  "#06b6d4",
  "#ec4899",
  "#84cc16",
  "#f97316",
  "#6366f1",
];

function DonutChart({
  data,
  title,
  subtitle,
  centerLabel,
  centerValue,
  height = 280,
  showLegend = true,
  legendPosition = "bottom",
  className,
  loading = false,
  colors = DEFAULT_COLORS,
  radius = ["50%", "72%"],
  onClick,
}: DonutChartProps) {
  const seriesData = data.map((item, index) => ({
    name: item.name,
    value: item.value,
    itemStyle: {
      color: item.color ?? colors[index % colors.length],
    },
  }));

  const total = data.reduce((sum, d) => sum + d.value, 0);

  const option = {
    tooltip: {
      trigger: "item",
      formatter: (params: { name: string; value: number; percent: number }) =>
        `<div style="font-size:13px">
          <strong>${params.name}</strong><br/>
          Count: <strong>${params.value}</strong><br/>
          Share: <strong>${params.percent.toFixed(1)}%</strong>
        </div>`,
    },
    legend: showLegend
      ? {
          orient: legendPosition === "right" ? "vertical" : "horizontal",
          [legendPosition === "right" ? "right" : "bottom"]: legendPosition === "right" ? "5%" : 0,
          [legendPosition === "right" ? "top" : "bottom"]: legendPosition === "right" ? "middle" : 0,
          itemWidth: 12,
          itemHeight: 12,
          borderRadius: 2,
          textStyle: {
            fontSize: 12,
            color: "var(--color-muted-foreground, #6b7280)",
          },
        }
      : undefined,
    series: [
      {
        name: title ?? "Data",
        type: "pie",
        radius,
        center: legendPosition === "right" ? ["35%", "50%"] : ["50%", "45%"],
        avoidLabelOverlap: true,
        itemStyle: {
          borderRadius: 4,
          borderColor: "var(--color-background, #fff)",
          borderWidth: 2,
        },
        label: {
          show: false,
          position: "center",
        },
        emphasis: {
          label: {
            show: true,
            fontSize: 14,
            fontWeight: "bold",
          },
          itemStyle: {
            shadowBlur: 8,
            shadowOffsetX: 0,
            shadowColor: "rgba(0, 0, 0, 0.15)",
          },
        },
        labelLine: { show: false },
        data: seriesData,
      },
    ],
    // Center text via graphic
    graphic: centerValue !== undefined || centerLabel
      ? [
          {
            type: "group",
            left: legendPosition === "right" ? "35%" : "center",
            top: "center",
            children: [
              {
                type: "text",
                z: 100,
                style: {
                  text: String(centerValue ?? total),
                  textAlign: "center",
                  font: "bold 24px sans-serif",
                  fill: "var(--color-foreground, #111827)",
                  y: -10,
                },
              },
              {
                type: "text",
                z: 100,
                style: {
                  text: centerLabel ?? "Total",
                  textAlign: "center",
                  font: "12px sans-serif",
                  fill: "var(--color-muted-foreground, #6b7280)",
                  y: 14,
                },
              },
            ],
          },
        ]
      : undefined,
  };

  const onEvents = onClick
    ? {
        click: (params: { name: string; value: number }) => {
          const item = data.find((d) => d.name === params.name);
          if (item) onClick(item);
        },
      }
    : {};

  return (
    <div className={cn("flex flex-col", className)}>
      {(title || subtitle) && (
        <div className="mb-2">
          {title && (
            <h3 className="text-sm font-semibold text-foreground">{title}</h3>
          )}
          {subtitle && (
            <p className="text-xs text-muted-foreground">{subtitle}</p>
          )}
        </div>
      )}
      <ReactECharts
        option={option}
        style={{ height, width: "100%" }}
        showLoading={loading}
        onEvents={onEvents as Record<string, (...args: unknown[]) => void> | undefined}
        opts={{ renderer: "svg" }}
      />
    </div>
  );
}

export { DonutChart };
export type { DonutChartProps };
