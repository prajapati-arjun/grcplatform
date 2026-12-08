"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import { formatRelativeTime } from "@/lib/utils";

export interface TimelineEvent {
  id: string;
  icon?: React.ReactNode;
  actor?: {
    name: string;
    avatarUrl?: string;
  };
  action: string;
  description?: string;
  timestamp: string | Date;
  entityLabel?: string;
  entityHref?: string;
  onEntityClick?: () => void;
  variant?: "default" | "success" | "warning" | "destructive" | "info";
}

interface ActivityTimelineProps {
  events: TimelineEvent[];
  className?: string;
  compact?: boolean;
  maxItems?: number;
  showLoadMore?: boolean;
  onLoadMore?: () => void;
}

const variantIconBg: Record<NonNullable<TimelineEvent["variant"]>, string> = {
  default: "bg-muted border-muted-foreground/30",
  success: "bg-green-100 border-green-300 dark:bg-green-900/30 dark:border-green-700",
  warning: "bg-yellow-100 border-yellow-300 dark:bg-yellow-900/30 dark:border-yellow-700",
  destructive: "bg-red-100 border-red-300 dark:bg-red-900/30 dark:border-red-700",
  info: "bg-blue-100 border-blue-300 dark:bg-blue-900/30 dark:border-blue-700",
};

const variantIconColor: Record<NonNullable<TimelineEvent["variant"]>, string> = {
  default: "text-muted-foreground",
  success: "text-green-600 dark:text-green-400",
  warning: "text-yellow-600 dark:text-yellow-400",
  destructive: "text-red-600 dark:text-red-400",
  info: "text-blue-600 dark:text-blue-400",
};

function ActivityTimeline({
  events,
  className,
  compact = false,
  maxItems,
  showLoadMore = false,
  onLoadMore,
}: ActivityTimelineProps) {
  const displayedEvents = maxItems ? events.slice(0, maxItems) : events;

  return (
    <div className={cn("flow-root", className)}>
      <ul role="list" className="-mb-8">
        {displayedEvents.map((event, index) => {
          const isLast = index === displayedEvents.length - 1 && !showLoadMore;
          const variant = event.variant ?? "default";

          return (
            <li key={event.id}>
              <div className="relative pb-8">
                {/* Connector line */}
                {!isLast && (
                  <span
                    className="absolute left-4 top-4 -ml-px h-full w-0.5 bg-border"
                    aria-hidden="true"
                  />
                )}

                <div className="relative flex items-start gap-3">
                  {/* Icon */}
                  <div
                    className={cn(
                      "relative flex h-8 w-8 flex-none items-center justify-center rounded-full border",
                      variantIconBg[variant]
                    )}
                    aria-hidden="true"
                  >
                    <span
                      className={cn(
                        "flex h-4 w-4 items-center justify-center",
                        variantIconColor[variant]
                      )}
                    >
                      {event.icon ?? (
                        <span className="h-2 w-2 rounded-full bg-current" />
                      )}
                    </span>
                  </div>

                  {/* Content */}
                  <div className={cn("min-w-0 flex-1", compact ? "py-1" : "pt-0.5")}>
                    <p className="text-sm text-foreground leading-relaxed">
                      {event.actor && (
                        <span className="font-semibold">{event.actor.name} </span>
                      )}
                      <span>{event.action}</span>
                      {event.entityLabel && (
                        <>
                          {" "}
                          {event.entityHref || event.onEntityClick ? (
                            <a
                              href={event.entityHref}
                              onClick={
                                event.onEntityClick
                                  ? (e) => {
                                      e.preventDefault();
                                      event.onEntityClick!();
                                    }
                                  : undefined
                              }
                              className="font-medium text-primary hover:underline"
                            >
                              {event.entityLabel}
                            </a>
                          ) : (
                            <span className="font-medium">{event.entityLabel}</span>
                          )}
                        </>
                      )}
                    </p>

                    {event.description && !compact && (
                      <p className="mt-1 text-xs text-muted-foreground">
                        {event.description}
                      </p>
                    )}

                    <time
                      dateTime={
                        typeof event.timestamp === "string"
                          ? event.timestamp
                          : event.timestamp.toISOString()
                      }
                      className="mt-1 block text-xs text-muted-foreground"
                    >
                      {formatRelativeTime(event.timestamp)}
                    </time>
                  </div>
                </div>
              </div>
            </li>
          );
        })}
      </ul>

      {showLoadMore && onLoadMore && (
        <div className="mt-2 flex justify-center">
          <button
            onClick={onLoadMore}
            className="text-sm text-primary hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded"
          >
            Load more activity
          </button>
        </div>
      )}

      {events.length === 0 && (
        <p className="py-8 text-center text-sm text-muted-foreground">
          No activity yet.
        </p>
      )}
    </div>
  );
}

export { ActivityTimeline };
export type { ActivityTimelineProps };
