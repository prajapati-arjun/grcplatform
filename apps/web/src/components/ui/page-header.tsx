"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import { Separator } from "@/components/ui/separator";

interface BreadcrumbItem {
  label: string;
  href?: string;
  onClick?: () => void;
}

interface PageHeaderProps {
  title: string;
  description?: string;
  breadcrumbs?: BreadcrumbItem[];
  actions?: React.ReactNode;
  badge?: React.ReactNode;
  tabs?: React.ReactNode;
  className?: string;
  withSeparator?: boolean;
}

function PageHeader({
  title,
  description,
  breadcrumbs,
  actions,
  badge,
  tabs,
  className,
  withSeparator = true,
}: PageHeaderProps) {
  return (
    <div className={cn("space-y-4", className)}>
      {/* Breadcrumbs */}
      {breadcrumbs && breadcrumbs.length > 0 && (
        <nav aria-label="Breadcrumb">
          <ol className="flex items-center gap-1 text-sm text-slate-500 flex-wrap">
            {breadcrumbs.map((crumb, index) => (
              <React.Fragment key={index}>
                {index > 0 && (
                  <li aria-hidden="true" className="text-slate-500/50">
                    /
                  </li>
                )}
                <li>
                  {crumb.href || crumb.onClick ? (
                    <a
                      href={crumb.href}
                      onClick={
                        crumb.onClick
                          ? (e) => {
                              e.preventDefault();
                              crumb.onClick!();
                            }
                          : undefined
                      }
                      className="hover:text-slate-900 transition-colors"
                      aria-current={
                        index === breadcrumbs.length - 1 ? "page" : undefined
                      }
                    >
                      {crumb.label}
                    </a>
                  ) : (
                    <span
                      aria-current={
                        index === breadcrumbs.length - 1 ? "page" : undefined
                      }
                      className={cn(
                        index === breadcrumbs.length - 1 && "text-slate-900 font-medium"
                      )}
                    >
                      {crumb.label}
                    </span>
                  )}
                </li>
              </React.Fragment>
            ))}
          </ol>
        </nav>
      )}

      {/* Header row */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-3 flex-wrap">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight" style={{ color: 'var(--theme-text-heading)' }}>
              {title}
            </h1>
            {badge}
          </div>
          {description && (
            <p className="text-xs sm:text-sm max-w-2xl" style={{ color: 'var(--theme-text-muted)' }}>
              {description}
            </p>
          )}
        </div>

        {actions && (
          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            {actions}
          </div>
        )}
      </div>

      {/* Tabs slot */}
      {tabs && <div>{tabs}</div>}

      {/* Separator */}
      {withSeparator && !tabs && <Separator />}
    </div>
  );
}

export { PageHeader };
export type { PageHeaderProps, BreadcrumbItem };
