"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

interface EmptyStateAction {
  label: string;
  onClick: () => void;
  variant?: "default" | "outline" | "secondary";
  icon?: React.ReactNode;
}

interface EmptyStateProps {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  action?: EmptyStateAction;
  secondaryAction?: EmptyStateAction;
  className?: string;
  size?: "sm" | "default" | "lg";
}

function EmptyState({
  icon,
  title,
  description,
  action,
  secondaryAction,
  className,
  size = "default",
}: EmptyStateProps) {
  const sizeClasses = {
    sm: {
      container: "py-8 px-4",
      iconWrapper: "h-10 w-10",
      iconSize: "h-5 w-5",
      title: "text-sm font-semibold",
      description: "text-xs",
    },
    default: {
      container: "py-16 px-6",
      iconWrapper: "h-14 w-14",
      iconSize: "h-7 w-7",
      title: "text-base font-semibold",
      description: "text-sm",
    },
    lg: {
      container: "py-24 px-8",
      iconWrapper: "h-20 w-20",
      iconSize: "h-10 w-10",
      title: "text-xl font-semibold",
      description: "text-base",
    },
  };

  const s = sizeClasses[size];

  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center text-center",
        s.container,
        className
      )}
      role="region"
      aria-label={title}
    >
      {icon && (
        <div
          className={cn(
            "mb-4 flex items-center justify-center rounded-full bg-slate-100",
            s.iconWrapper
          )}
          aria-hidden="true"
        >
          <span className={cn("text-slate-400", s.iconSize)}>
            {icon}
          </span>
        </div>
      )}

      <h3 className={cn("text-slate-800", s.title)}>{title}</h3>

      {description && (
        <p className={cn("mt-1.5 max-w-sm text-slate-400", s.description)}>
          {description}
        </p>
      )}

      {(action || secondaryAction) && (
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          {action && (
            <Button
              variant={action.variant ?? "default"}
              onClick={action.onClick}
              size={size === "sm" ? "sm" : "default"}
            >
              {action.icon && <span className="mr-1.5">{action.icon}</span>}
              {action.label}
            </Button>
          )}
          {secondaryAction && (
            <Button
              variant={secondaryAction.variant ?? "outline"}
              onClick={secondaryAction.onClick}
              size={size === "sm" ? "sm" : "default"}
            >
              {secondaryAction.icon && (
                <span className="mr-1.5">{secondaryAction.icon}</span>
              )}
              {secondaryAction.label}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

export { EmptyState };
export type { EmptyStateProps, EmptyStateAction };
