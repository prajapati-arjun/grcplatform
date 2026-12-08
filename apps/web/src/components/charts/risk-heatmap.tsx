"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

export interface RiskCell {
  likelihood: number;
  impact: number;
  count: number;
  risks?: { id: string; title: string }[];
}

interface RiskHeatmapProps {
  cells?: RiskCell[];
  onCellClick?: (cell: { likelihood: number; impact: number; count: number }) => void;
  className?: string;
  showLabels?: boolean;
  title?: string;
}

function getCellColor(likelihood: number, impact: number): string {
  const score = likelihood * impact;
  if (score >= 20) return "bg-red-500 hover:bg-red-600";
  if (score >= 15) return "bg-orange-400 hover:bg-orange-500";
  if (score >= 10) return "bg-yellow-300 hover:bg-yellow-400";
  if (score >= 5) return "bg-lime-300 hover:bg-lime-400";
  return "bg-green-200 hover:bg-green-300";
}

function getCellTextColor(likelihood: number, impact: number): string {
  const score = likelihood * impact;
  if (score >= 15) return "text-white";
  return "text-gray-800";
}

function getRiskLabel(likelihood: number, impact: number): string {
  const score = likelihood * impact;
  if (score >= 20) return "Critical";
  if (score >= 15) return "High";
  if (score >= 10) return "Medium";
  if (score >= 5) return "Low";
  return "Minimal";
}

const LIKELIHOOD_LABELS = ["Rare", "Unlikely", "Possible", "Likely", "Almost Certain"];
const IMPACT_LABELS = ["Negligible", "Minor", "Moderate", "Major", "Catastrophic"];

function RiskHeatmap({
  cells = [],
  onCellClick,
  className,
  showLabels = true,
  title,
}: RiskHeatmapProps) {
  // Build a lookup map: "likelihood-impact" -> count
  const cellMap = new Map<string, RiskCell>();
  cells.forEach((cell) => {
    cellMap.set(`${cell.likelihood}-${cell.impact}`, cell);
  });

  return (
    <div className={cn("space-y-3", className)}>
      {title && (
        <h3 className="text-sm font-semibold text-foreground">{title}</h3>
      )}

      <div className="flex gap-2">
        {/* Y-axis label */}
        <div className="flex items-center justify-center">
          <span
            className="text-[10px] font-medium text-muted-foreground whitespace-nowrap"
            style={{ writingMode: "vertical-rl", transform: "rotate(180deg)" }}
          >
            Impact (Consequence)
          </span>
        </div>

        <div className="flex-1 min-w-0">
          {/* Y-axis labels + grid rows — Impact 5 (top) to 1 (bottom) */}
          <div className="flex flex-col gap-1">
            {[5, 4, 3, 2, 1].map((impact) => (
              <div key={impact} className="flex items-center gap-1">
                {/* Impact label */}
                {showLabels && (
                  <div className="w-20 shrink-0 text-right">
                    <span className="text-[10px] text-muted-foreground leading-tight">
                      {impact}. {IMPACT_LABELS[impact - 1]}
                    </span>
                  </div>
                )}

                {/* Grid row */}
                <div className="flex flex-1 gap-1">
                  {[1, 2, 3, 4, 5].map((likelihood) => {
                    const key = `${likelihood}-${impact}`;
                    const cell = cellMap.get(key);
                    const count = cell?.count ?? 0;
                    const score = likelihood * impact;

                    return (
                      <button
                        key={key}
                        className={cn(
                          "flex-1 aspect-square min-h-[40px] min-w-[40px] rounded-sm flex flex-col items-center justify-center gap-0.5 transition-all duration-150",
                          getCellColor(likelihood, impact),
                          getCellTextColor(likelihood, impact),
                          onCellClick && "cursor-pointer",
                          !onCellClick && "cursor-default",
                          count > 0 && "ring-1 ring-white/30"
                        )}
                        onClick={() =>
                          onCellClick?.({ likelihood, impact, count })
                        }
                        aria-label={`${getRiskLabel(likelihood, impact)} risk: Likelihood ${likelihood}, Impact ${impact}. ${count} risk${count !== 1 ? "s" : ""}`}
                        title={`L${likelihood} × I${impact} = ${score} (${getRiskLabel(likelihood, impact)})\n${count} risk${count !== 1 ? "s" : ""}`}
                      >
                        {count > 0 && (
                          <span className="text-sm font-bold leading-none">
                            {count}
                          </span>
                        )}
                        <span className="text-[9px] opacity-70 leading-none">
                          {score}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}

            {/* X-axis labels */}
            {showLabels && (
              <div className="flex items-start gap-1">
                <div className="w-20 shrink-0" />
                <div className="flex flex-1 gap-1">
                  {[1, 2, 3, 4, 5].map((l) => (
                    <div
                      key={l}
                      className="flex-1 text-center"
                    >
                      <span className="text-[10px] text-muted-foreground leading-tight">
                        {l}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* X-axis label */}
      <div className={cn("text-center", showLabels && "ml-22")}>
        <span className="text-[10px] font-medium text-muted-foreground">
          Likelihood (Probability)
        </span>
      </div>

      {/* Legend */}
      <div className="flex items-center justify-center gap-3 flex-wrap pt-1">
        {[
          { label: "Minimal (1-4)", color: "bg-green-200" },
          { label: "Low (5-9)", color: "bg-lime-300" },
          { label: "Medium (10-14)", color: "bg-yellow-300" },
          { label: "High (15-19)", color: "bg-orange-400" },
          { label: "Critical (20-25)", color: "bg-red-500" },
        ].map(({ label, color }) => (
          <div key={label} className="flex items-center gap-1.5">
            <span
              className={cn("h-3 w-3 rounded-sm shrink-0", color)}
              aria-hidden="true"
            />
            <span className="text-[11px] text-muted-foreground">{label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export { RiskHeatmap };
export type { RiskHeatmapProps };
