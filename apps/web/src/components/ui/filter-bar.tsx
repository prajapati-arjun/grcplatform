"use client";

import * as React from "react";
import { Search, X, Filter, ChevronDown, BookmarkIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export interface FilterOption {
  label: string;
  value: string;
}

export interface FilterConfig {
  id: string;
  label: string;
  options: FilterOption[];
  multi?: boolean;
}

export interface ActiveFilter {
  filterId: string;
  filterLabel: string;
  value: string;
  valueLabel: string;
}

export interface SavedView {
  id: string;
  name: string;
}

export interface FilterBarProps {
  filters?: FilterConfig[];
  activeFilters?: ActiveFilter[];
  onFilterChange?: (filterId: string, value: string) => void;
  onFilterRemove?: (filterId: string, value: string) => void;
  onClearAll?: () => void;
  search?: string;
  onSearchChange?: (value: string) => void;
  searchPlaceholder?: string;
  savedViews?: SavedView[];
  onSavedViewSelect?: (viewId: string) => void;
  className?: string;
  children?: React.ReactNode;
}

function FilterChip({
  filter,
  onRemove,
}: {
  filter: ActiveFilter;
  onRemove: () => void;
}) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 border border-primary/20 px-2.5 py-1 text-xs font-medium text-primary">
      <span className="text-primary/70">{filter.filterLabel}:</span>
      {filter.valueLabel}
      <button
        onClick={onRemove}
        className="ml-0.5 rounded-full p-0.5 hover:bg-primary/20 focus:outline-none focus-visible:ring-1 focus-visible:ring-primary transition-colors"
        aria-label={`Remove filter: ${filter.filterLabel} ${filter.valueLabel}`}
      >
        <X className="h-3 w-3" />
      </button>
    </span>
  );
}

function FilterBar({
  filters = [],
  activeFilters = [],
  onFilterChange,
  onFilterRemove,
  onClearAll,
  search = "",
  onSearchChange,
  searchPlaceholder = "Search...",
  savedViews = [],
  onSavedViewSelect,
  className,
  children,
}: FilterBarProps) {
  const hasActiveFilters = activeFilters.length > 0;

  return (
    <div className={cn("space-y-3", className)}>
      {/* Controls row */}
      <div className="flex flex-wrap items-center gap-2">
        {/* Search */}
        {onSearchChange !== undefined && (
          <div className="relative w-full sm:min-w-[200px] sm:flex-1 sm:max-w-sm">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder={searchPlaceholder}
              className={cn(
                "flex h-9 w-full rounded-md border border-slate-200 dark:border-slate-700 bg-transparent pl-9 pr-3 py-1 text-sm shadow-sm dark:text-slate-200",
                "placeholder:text-slate-500 dark:placeholder:text-slate-400",
                "focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-indigo-500/30",
                "disabled:cursor-not-allowed disabled:opacity-50"
              )}
              aria-label="Search"
            />
            {search && (
              <button
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-sm text-slate-500 hover:text-slate-900 dark:hover:text-slate-100"
                onClick={() => onSearchChange("")}
                aria-label="Clear search"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        )}

        {/* Filter dropdowns */}
        {filters.map((filter) => {
          const activeForFilter = activeFilters.filter(
            (af) => af.filterId === filter.id
          );
          const isActive = activeForFilter.length > 0;

          return (
            <DropdownMenu key={filter.id}>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="outline"
                  size="sm"
                  className={cn(
                    "gap-1.5 h-9",
                    isActive && "border-primary/50 bg-primary/5 text-primary"
                  )}
                >
                  <Filter className="h-3.5 w-3.5" />
                  {filter.label}
                  {isActive && (
                    <span className="ml-0.5 rounded-full bg-primary/20 px-1.5 py-0.5 text-[10px] font-semibold leading-none">
                      {activeForFilter.length}
                    </span>
                  )}
                  <ChevronDown className="h-3.5 w-3.5 opacity-50" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-48">
                <DropdownMenuLabel>{filter.label}</DropdownMenuLabel>
                <DropdownMenuSeparator />
                {filter.options.map((option) => {
                  const isSelected = activeForFilter.some(
                    (af) => af.value === option.value
                  );
                  return (
                    <DropdownMenuItem
                      key={option.value}
                      onSelect={() => {
                        if (isSelected) {
                          onFilterRemove?.(filter.id, option.value);
                        } else {
                          onFilterChange?.(filter.id, option.value);
                        }
                      }}
                      className="gap-2"
                    >
                      <span
                        className={cn(
                          "flex h-4 w-4 items-center justify-center rounded-sm border",
                          isSelected
                            ? "border-primary bg-primary text-primary-foreground"
                            : "border-muted-foreground/40"
                        )}
                        aria-hidden="true"
                      >
                        {isSelected && (
                          <svg
                            viewBox="0 0 8 8"
                            fill="none"
                            className="h-2.5 w-2.5"
                          >
                            <path
                              d="M1.5 4L3.5 6L6.5 2"
                              stroke="currentColor"
                              strokeWidth="1.5"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                          </svg>
                        )}
                      </span>
                      {option.label}
                    </DropdownMenuItem>
                  );
                })}
              </DropdownMenuContent>
            </DropdownMenu>
          );
        })}

        {/* Custom slot */}
        {children}

        {/* Saved views */}
        {savedViews.length > 0 && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="sm" className="gap-1.5 h-9 ml-auto">
                <BookmarkIcon className="h-3.5 w-3.5" />
                Saved views
                <ChevronDown className="h-3.5 w-3.5 opacity-50" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              <DropdownMenuLabel>Saved views</DropdownMenuLabel>
              <DropdownMenuSeparator />
              {savedViews.map((view) => (
                <DropdownMenuItem
                  key={view.id}
                  onSelect={() => onSavedViewSelect?.(view.id)}
                >
                  {view.name}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        )}

        {/* Clear all */}
        {hasActiveFilters && onClearAll && (
          <Button
            variant="ghost"
            size="sm"
            onClick={onClearAll}
            className="h-9 text-slate-500 hover:text-slate-900 dark:hover:text-slate-100"
          >
            <X className="h-3.5 w-3.5 mr-1" />
            Clear all
          </Button>
        )}
      </div>

      {/* Active filter chips */}
      {hasActiveFilters && (
        <div
          className="flex flex-wrap items-center gap-2"
          role="list"
          aria-label="Active filters"
        >
          <span className="text-xs text-slate-500 dark:text-slate-400">Filters:</span>
          {activeFilters.map((filter, i) => (
            <div key={`${filter.filterId}-${filter.value}-${i}`} role="listitem">
              <FilterChip
                filter={filter}
                onRemove={() =>
                  onFilterRemove?.(filter.filterId, filter.value)
                }
              />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export { FilterBar };
