"use client";

import * as React from "react";
import { Check, X, Clock, AlertCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatDate } from "@/lib/utils";

export type StepStatus =
  | "pending"
  | "in_progress"
  | "approved"
  | "rejected"
  | "skipped";

export interface ApprovalStep {
  id: string;
  label: string;
  description?: string;
  status: StepStatus;
  actor?: {
    name: string;
    role?: string;
    avatarUrl?: string;
  };
  timestamp?: string | Date;
  comment?: string;
}

interface ApprovalStepperProps {
  steps: ApprovalStep[];
  className?: string;
  orientation?: "horizontal" | "vertical";
}

const statusConfig: Record<
  StepStatus,
  {
    icon: React.ReactNode;
    bgClass: string;
    borderClass: string;
    iconClass: string;
    labelClass: string;
  }
> = {
  pending: {
    icon: <span className="h-2 w-2 rounded-full bg-current" />,
    bgClass: "bg-muted",
    borderClass: "border-muted-foreground/30",
    iconClass: "text-muted-foreground",
    labelClass: "text-muted-foreground",
  },
  in_progress: {
    icon: <Clock className="h-3.5 w-3.5" />,
    bgClass: "bg-blue-100 dark:bg-blue-900/30",
    borderClass: "border-blue-400",
    iconClass: "text-blue-600 dark:text-blue-400",
    labelClass: "text-foreground",
  },
  approved: {
    icon: <Check className="h-3.5 w-3.5" strokeWidth={3} />,
    bgClass: "bg-green-100 dark:bg-green-900/30",
    borderClass: "border-green-500",
    iconClass: "text-green-600 dark:text-green-400",
    labelClass: "text-foreground",
  },
  rejected: {
    icon: <X className="h-3.5 w-3.5" strokeWidth={3} />,
    bgClass: "bg-red-100 dark:bg-red-900/30",
    borderClass: "border-red-500",
    iconClass: "text-red-600 dark:text-red-400",
    labelClass: "text-foreground",
  },
  skipped: {
    icon: <AlertCircle className="h-3.5 w-3.5" />,
    bgClass: "bg-muted",
    borderClass: "border-muted-foreground/30",
    iconClass: "text-muted-foreground",
    labelClass: "text-muted-foreground line-through",
  },
};

function HorizontalStepper({ steps }: { steps: ApprovalStep[] }) {
  return (
    <nav aria-label="Approval steps">
      <ol className="flex items-start">
        {steps.map((step, index) => {
          const config = statusConfig[step.status];
          const isLast = index === steps.length - 1;

          return (
            <li key={step.id} className="flex flex-1 items-center">
              <div className="flex flex-col items-center gap-2">
                {/* Circle indicator */}
                <div
                  className={cn(
                    "flex h-8 w-8 items-center justify-center rounded-full border-2 shrink-0 transition-colors",
                    config.bgClass,
                    config.borderClass
                  )}
                  aria-label={`${step.label}: ${step.status}`}
                >
                  <span className={cn("flex items-center justify-center", config.iconClass)}>
                    {config.icon}
                  </span>
                </div>

                {/* Step label */}
                <div className="text-center min-w-[80px] max-w-[120px]">
                  <p className={cn("text-xs font-medium", config.labelClass)}>
                    {step.label}
                  </p>
                  {step.actor && (
                    <p className="text-[10px] text-muted-foreground mt-0.5">
                      {step.actor.name}
                    </p>
                  )}
                  {step.timestamp && (
                    <p className="text-[10px] text-muted-foreground">
                      {formatDate(step.timestamp)}
                    </p>
                  )}
                </div>
              </div>

              {/* Connector */}
              {!isLast && (
                <div
                  className={cn(
                    "mx-1 h-0.5 flex-1 transition-colors",
                    step.status === "approved" || step.status === "skipped"
                      ? "bg-green-400"
                      : "bg-border"
                  )}
                  aria-hidden="true"
                />
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

function VerticalStepper({ steps }: { steps: ApprovalStep[] }) {
  return (
    <nav aria-label="Approval steps">
      <ol className="space-y-0">
        {steps.map((step, index) => {
          const config = statusConfig[step.status];
          const isLast = index === steps.length - 1;

          return (
            <li key={step.id} className="relative flex gap-4">
              {/* Connector + circle column */}
              <div className="flex flex-col items-center">
                <div
                  className={cn(
                    "flex h-8 w-8 items-center justify-center rounded-full border-2 shrink-0 z-10",
                    config.bgClass,
                    config.borderClass
                  )}
                  aria-label={`${step.label}: ${step.status}`}
                >
                  <span className={cn("flex items-center justify-center", config.iconClass)}>
                    {config.icon}
                  </span>
                </div>
                {!isLast && (
                  <div
                    className={cn(
                      "w-0.5 flex-1 min-h-[24px]",
                      step.status === "approved" ? "bg-green-400" : "bg-border"
                    )}
                    aria-hidden="true"
                  />
                )}
              </div>

              {/* Content */}
              <div className={cn("pb-6 pt-1 min-w-0 flex-1", isLast && "pb-0")}>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className={cn("text-sm font-medium", config.labelClass)}>
                      {step.label}
                    </p>
                    {step.description && (
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {step.description}
                      </p>
                    )}
                  </div>
                  {step.timestamp && (
                    <time className="text-xs text-muted-foreground whitespace-nowrap shrink-0">
                      {formatDate(step.timestamp)}
                    </time>
                  )}
                </div>

                {step.actor && (
                  <p className="mt-1 text-xs text-muted-foreground">
                    By{" "}
                    <span className="font-medium text-foreground">
                      {step.actor.name}
                    </span>
                    {step.actor.role && ` · ${step.actor.role}`}
                  </p>
                )}

                {step.comment && (
                  <blockquote className="mt-2 rounded-md border-l-2 border-muted-foreground/30 bg-muted/50 pl-3 pr-2 py-2">
                    <p className="text-xs text-muted-foreground italic">
                      &ldquo;{step.comment}&rdquo;
                    </p>
                  </blockquote>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

function ApprovalStepper({
  steps,
  className,
  orientation = "horizontal",
}: ApprovalStepperProps) {
  return (
    <div className={className}>
      {orientation === "horizontal" ? (
        <HorizontalStepper steps={steps} />
      ) : (
        <VerticalStepper steps={steps} />
      )}
    </div>
  );
}

export { ApprovalStepper };
export type { ApprovalStepperProps };
