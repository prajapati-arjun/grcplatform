"use client";

import * as React from "react";
import ReactECharts from "echarts-for-react";
import { cn } from "@/lib/utils";

export interface TrendSeries {
  name: string;
  data: number[];
  color?: string;
  type?: "line" | "area";
  dashed?: boolean;
}

interface TrendChartProps {
  series: TrendSeries[];
  xLabels: string[];
  title?: string;
  subtitle?: string;
  height?: number;
  yAxisLabel?: string;
  xAxisLabel?: string;
  showLegend?: boolean;
  showArea?: boolean;
  smooth?: boolean;
  valueFormatter?: (value: number) => string;
  className?: string;
  loading?: boolean;
  yMin?: number;
  yMax?: number;
}

const DEFAULT_COLORS = [
  "#3b82f6",
  "#10b981",
  "#f59e0b",
  "#ef4444",
  "#8b5cf6",
  "#06b6d4",
];

function TrendChart({
  series,
  xLabels,
  title,
  subtitle,
  height = 280,
  yAxisLabel,
  xAxisLabel,
  showLegend = true,
  showArea = true,
  smooth = true,
  valueFormatter = (v) => String(v),
  className,
  loading = false,
  yMin,
  yMax,
}: TrendChartProps) {
  const seriesOptions = series.map((s, index) => {
    const color = s.color ?? DEFAULT_COLORS[index % DEFAULT_COLORS.length];
    const isArea = s.type === "area" || (showArea && s.type !== "line");

    return {
      name: s.name,
      type: "line",
      smooth,
      data: s.data,
      symbol: "circle",
      symbolSize: 5,
      showSymbol: false,
      lineStyle: {
        width: 2,
        color,
        type: s.dashed ? "dashed" : "solid",
      },
      itemStyle: { color },
      ...(isArea
        ? {
            areaStyle: {
              color: {
                type: "linear",
                x: 0,
                y: 0,
                x2: 0,
                y2: 1,
                colorStops: [
                  { offset: 0, color: `${color}33` },
                  { offset: 1, color: `${color}00` },
                ],
              },
            },
          }
        : {}),
      emphasis: {
        focus: "series",
        itemStyle: {
          symbolSize: 7,
          color,
        },
      },
    };
  });

  const option = {
    tooltip: {
      trigger: "axis",
      axisPointer: {
        type: "cross",
        label: { backgroundColor: "#6a7985" },
      },
      formatter: (
        params: Array<{ seriesName: string; value: number; axisValue: string }>
      ) => {
        const header = `<div style="margin-bottom:6px;font-size:12px;font-weight:600">${params[0].axisValue}</div>`;
        const rows = params
          .map(
            (p) =>
              `<div style="display:flex;align-items:center;gap:6px;font-size:12px">
                <span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${
                  series[
                    series.findIndex((s) => s.name === p.seriesName)
                  ]?.color ?? DEFAULT_COLORS[0]
                }"></span>
                <span>${p.seriesName}: <strong>${valueFormatter(p.value)}</strong></span>
              </div>`
          )
          .join("");
        return `<div style="padding:4px 2px">${header}${rows}</div>`;
      },
    },
    legend: showLegend
      ? {
          show: series.length > 1,
          bottom: 0,
          itemWidth: 10,
          itemHeight: 10,
          borderRadius: 5,
          textStyle: {
            fontSize: 11,
            color: "var(--color-muted-foreground, #6b7280)",
          },
        }
      : { show: false },
    grid: {
      left: "3%",
      right: "3%",
      top: "8%",
      bottom: showLegend && series.length > 1 ? "14%" : "8%",
      containLabel: true,
    },
    xAxis: {
      type: "category",
      data: xLabels,
      name: xAxisLabel,
      boundaryGap: false,
      axisLine: { lineStyle: { color: "var(--color-border, #e5e7eb)" } },
      axisTick: { show: false },
      axisLabel: {
        fontSize: 11,
        color: "var(--color-muted-foreground, #6b7280)",
        rotate: xLabels.length > 12 ? 30 : 0,
        interval: xLabels.length > 20 ? Math.floor(xLabels.length / 12) : "auto",
      },
    },
    yAxis: {
      type: "value",
      name: yAxisLabel,
      nameLocation: "middle",
      nameGap: 40,
      nameTextStyle: {
        fontSize: 11,
        color: "var(--color-muted-foreground, #6b7280)",
      },
      min: yMin,
      max: yMax,
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: {
        fontSize: 11,
        color: "var(--color-muted-foreground, #6b7280)",
        formatter: valueFormatter,
      },
      splitLine: {
        lineStyle: {
          color: "var(--color-border, #e5e7eb)",
          type: "dashed",
        },
      },
    },
    series: seriesOptions,
  };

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
        opts={{ renderer: "svg" }}
      />
    </div>
  );
}

export { TrendChart };
export type { TrendChartProps };
