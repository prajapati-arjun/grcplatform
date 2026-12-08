"use client";

import * as React from "react";
import ReactECharts from "echarts-for-react";
import { cn } from "@/lib/utils";

export interface BarChartDataItem {
  label: string;
  value: number;
  color?: string;
  secondaryValue?: number;
}

interface BarChartProps {
  data: BarChartDataItem[];
  title?: string;
  subtitle?: string;
  orientation?: "horizontal" | "vertical";
  height?: number;
  showValues?: boolean;
  valueFormatter?: (value: number) => string;
  xAxisLabel?: string;
  yAxisLabel?: string;
  color?: string;
  secondaryColor?: string;
  secondaryLabel?: string;
  className?: string;
  loading?: boolean;
  onClick?: (item: BarChartDataItem) => void;
}

function BarChart({
  data,
  title,
  subtitle,
  orientation = "horizontal",
  height = 300,
  showValues = true,
  valueFormatter = (v) => String(v),
  xAxisLabel,
  yAxisLabel,
  color = "#3b82f6",
  secondaryColor = "#10b981",
  secondaryLabel,
  className,
  loading = false,
  onClick,
}: BarChartProps) {
  const labels = data.map((d) => d.label);
  const values = data.map((d) => d.value);
  const secondaryValues = data.some((d) => d.secondaryValue !== undefined)
    ? data.map((d) => d.secondaryValue ?? 0)
    : null;

  const isHorizontal = orientation === "horizontal";

  const series = [
    {
      type: "bar",
      data: data.map((d) => ({
        value: d.value,
        itemStyle: { color: d.color ?? color, borderRadius: isHorizontal ? [0, 4, 4, 0] : [4, 4, 0, 0] },
      })),
      name: title ?? "Value",
      label: showValues
        ? {
            show: true,
            position: isHorizontal ? "right" : "top",
            formatter: (params: { value: number }) => valueFormatter(params.value),
            fontSize: 11,
            color: "var(--color-muted-foreground, #6b7280)",
          }
        : { show: false },
      barMaxWidth: isHorizontal ? 20 : 40,
    },
    ...(secondaryValues
      ? [
          {
            type: "bar",
            data: secondaryValues.map((v) => ({
              value: v,
              itemStyle: { color: secondaryColor, borderRadius: isHorizontal ? [0, 4, 4, 0] : [4, 4, 0, 0] },
            })),
            name: secondaryLabel ?? "Secondary",
            label: showValues
              ? {
                  show: true,
                  position: isHorizontal ? "right" : "top",
                  formatter: (params: { value: number }) => valueFormatter(params.value),
                  fontSize: 11,
                  color: "var(--color-muted-foreground, #6b7280)",
                }
              : { show: false },
            barMaxWidth: isHorizontal ? 20 : 40,
          },
        ]
      : []),
  ];

  const option = {
    tooltip: {
      trigger: "axis",
      axisPointer: { type: "shadow" },
      formatter: (params: Array<{ seriesName: string; value: number; name: string }>) => {
        return `<div style="font-size:12px">
          <strong>${params[0].name}</strong><br/>
          ${params.map((p) => `${p.seriesName}: <strong>${valueFormatter(p.value)}</strong>`).join("<br/>")}
        </div>`;
      },
    },
    grid: {
      left: isHorizontal ? "2%" : "3%",
      right: isHorizontal ? "15%" : "4%",
      top: secondaryValues ? "10%" : "5%",
      bottom: xAxisLabel ? "12%" : "5%",
      containLabel: true,
    },
    legend: secondaryValues
      ? {
          show: true,
          bottom: 0,
          itemWidth: 10,
          itemHeight: 10,
          textStyle: { fontSize: 11, color: "var(--color-muted-foreground, #6b7280)" },
        }
      : { show: false },
    xAxis: isHorizontal
      ? {
          type: "value",
          name: xAxisLabel,
          nameLocation: "middle",
          nameGap: 25,
          nameTextStyle: { fontSize: 11, color: "var(--color-muted-foreground, #6b7280)" },
          axisLine: { show: false },
          axisTick: { show: false },
          axisLabel: {
            fontSize: 11,
            color: "var(--color-muted-foreground, #6b7280)",
            formatter: valueFormatter,
          },
          splitLine: {
            lineStyle: { color: "var(--color-border, #e5e7eb)", type: "dashed" },
          },
        }
      : {
          type: "category",
          data: labels,
          name: xAxisLabel,
          axisLine: { lineStyle: { color: "var(--color-border, #e5e7eb)" } },
          axisTick: { show: false },
          axisLabel: {
            fontSize: 11,
            color: "var(--color-muted-foreground, #6b7280)",
            rotate: labels.length > 8 ? 30 : 0,
            overflow: "truncate",
            width: 80,
          },
        },
    yAxis: isHorizontal
      ? {
          type: "category",
          data: labels,
          name: yAxisLabel,
          axisLine: { show: false },
          axisTick: { show: false },
          axisLabel: {
            fontSize: 11,
            color: "var(--color-muted-foreground, #6b7280)",
            overflow: "truncate",
            width: 120,
          },
        }
      : {
          type: "value",
          name: yAxisLabel,
          nameLocation: "middle",
          nameGap: 40,
          nameTextStyle: { fontSize: 11, color: "var(--color-muted-foreground, #6b7280)" },
          axisLine: { show: false },
          axisTick: { show: false },
          axisLabel: {
            fontSize: 11,
            color: "var(--color-muted-foreground, #6b7280)",
            formatter: valueFormatter,
          },
          splitLine: {
            lineStyle: { color: "var(--color-border, #e5e7eb)", type: "dashed" },
          },
        },
    series,
  };

  const onEvents = onClick
    ? {
        click: (params: { name: string }) => {
          const item = data.find((d) => d.label === params.name);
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

export { BarChart };
export type { BarChartProps };
