"use client";

import * as React from "react";
import { X, ChevronDown, Copy, Check } from "lucide-react";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

// ── Width Variants ──────────────────────────────────────────
const WIDTH_MAP = {
  default: "sm:max-w-[580px]",
  wide: "sm:max-w-[720px]",
  full: "sm:max-w-[960px]",
} as const;

// ── Surface Variants ────────────────────────────────────────
// "light" → solid white for GRC / general inspection panels
// "dark"  → deep navy for CNAPP / SOC-style panels
type DrawerVariant = "light" | "dark";

// ── DetailDrawer ────────────────────────────────────────────
// Enterprise-grade right-side inspection panel.
//
// Design principles:
//   • Solid surface — no translucency, no blur competition
//   • Strong shadow separation from dimmed background
//   • Clear typography hierarchy: bold title → muted subtitle
//   • Sticky header and footer for persistent context/actions
//   • 24px internal padding for comfortable reading
//   • Clean section rhythm with visible dividers

interface DetailDrawerProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  badge?: React.ReactNode;
  icon?: React.ReactNode;
  tabs?: { id: string; label: string; count?: number }[];
  activeTab?: string;
  onTabChange?: (tabId: string) => void;
  actions?: React.ReactNode;
  footer?: React.ReactNode;
  children: React.ReactNode;
  width?: keyof typeof WIDTH_MAP;
  variant?: DrawerVariant;
}

function DetailDrawer({
  open,
  onClose,
  title,
  subtitle,
  badge,
  icon,
  tabs,
  activeTab,
  onTabChange,
  actions,
  footer,
  children,
  width = "default",
  variant = "light",
}: DetailDrawerProps) {
  const isDark = variant === "dark";

  return (
    <Sheet open={open} onOpenChange={(isOpen) => !isOpen && onClose()}>
      <SheetContent
        side="right"
        variant={variant}
        showClose={false}
        className={cn("flex flex-col p-0 w-full", WIDTH_MAP[width])}
      >
        {/* ── Sticky Header ─────────────────────────────── */}
        <div
          className={cn(
            "flex-shrink-0 px-6 py-5",
            isDark
              ? "border-b border-[#1c2c4a] bg-[#0d1830]"
              : "border-b border-slate-200 bg-white"
          )}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">
              {icon && (
                <div
                  className={cn(
                    "flex-shrink-0 mt-0.5",
                    isDark ? "text-slate-400" : "text-slate-500"
                  )}
                >
                  {icon}
                </div>
              )}
              <div className="min-w-0">
                <div className="flex items-center gap-2.5 flex-wrap">
                  <h2
                    className={cn(
                      "text-[17px] font-bold leading-snug truncate",
                      isDark ? "text-white" : "text-slate-900"
                    )}
                  >
                    {title}
                  </h2>
                  {badge}
                </div>
                {subtitle && (
                  <p
                    className={cn(
                      "mt-1.5 text-[13px] truncate",
                      isDark ? "text-slate-400" : "text-slate-500"
                    )}
                  >
                    {subtitle}
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 flex-shrink-0">
              {actions}
              <button
                type="button"
                onClick={onClose}
                className={cn(
                  "inline-flex items-center justify-center rounded-lg p-2",
                  "transition-colors",
                  "focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/50",
                  isDark
                    ? "text-slate-500 hover:text-white hover:bg-[#1a2540]"
                    : "text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                )}
                aria-label="Close drawer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>

        {/* ── Tab Bar ─────────────────────────────────────── */}
        {tabs && tabs.length > 0 && (
          <div
            className={cn(
              "flex-shrink-0 px-6",
              isDark
                ? "border-b border-[#1c2c4a] bg-[#0b1528]"
                : "border-b border-slate-200 bg-slate-50/60"
            )}
          >
            <nav className="flex gap-0 -mb-px" role="tablist">
              {tabs.map((tab) => {
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => onTabChange?.(tab.id)}
                    className={cn(
                      "relative px-3.5 py-2.5 text-[13px] font-semibold transition-colors whitespace-nowrap",
                      "focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500",
                      isDark
                        ? isActive
                          ? "text-indigo-400"
                          : "text-slate-500 hover:text-slate-300"
                        : isActive
                          ? "text-indigo-600"
                          : "text-slate-500 hover:text-slate-700"
                    )}
                  >
                    <span className="flex items-center gap-1.5">
                      {tab.label}
                      {typeof tab.count === "number" && (
                        <span
                          className={cn(
                            "inline-flex items-center justify-center min-w-[1.25rem] h-5 px-1.5 rounded-full text-[11px] font-bold",
                            isDark
                              ? isActive
                                ? "bg-indigo-500/15 text-indigo-400"
                                : "bg-[#1a2540] text-slate-400"
                              : isActive
                                ? "bg-indigo-100 text-indigo-600"
                                : "bg-slate-200/80 text-slate-500"
                          )}
                        >
                          {tab.count}
                        </span>
                      )}
                    </span>
                    {isActive && (
                      <span
                        className={cn(
                          "absolute inset-x-0 bottom-0 h-0.5 rounded-t-full",
                          isDark ? "bg-indigo-500" : "bg-indigo-600"
                        )}
                      />
                    )}
                  </button>
                );
              })}
            </nav>
          </div>
        )}

        {/* ── Scrollable Content ─────────────────────────── */}
        <div className="flex-1 overflow-y-auto px-6 py-6">{children}</div>

        {/* ── Sticky Footer ──────────────────────────────── */}
        {footer && (
          <div
            className={cn(
              "flex-shrink-0 px-6 py-4",
              isDark
                ? "border-t border-[#1c2c4a] bg-[#091322]"
                : "border-t border-slate-200 bg-slate-50"
            )}
          >
            {footer}
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}

DetailDrawer.displayName = "DetailDrawer";

// ── DetailSection ───────────────────────────────────────────
// Clean section blocks with strong headings, visible dividers,
// and comfortable vertical rhythm.
//
// Light mode: solid top border, slate-800 heading, generous mb.
// Dark mode: subtle border, slate-400 uppercase heading.

interface DetailSectionProps {
  title: string;
  actions?: React.ReactNode;
  collapsible?: boolean;
  defaultOpen?: boolean;
  children: React.ReactNode;
  variant?: DrawerVariant;
}

function DetailSection({
  title,
  actions,
  collapsible = false,
  defaultOpen = true,
  children,
  variant = "light",
}: DetailSectionProps) {
  const [isOpen, setIsOpen] = React.useState(defaultOpen);
  const isDark = variant === "dark";

  const handleToggle = React.useCallback(() => {
    if (collapsible) {
      setIsOpen((prev) => !prev);
    }
  }, [collapsible]);

  return (
    <div
      className={cn(
        "mb-6 last:mb-0",
        // Visible top divider between sections (not the first one)
        isDark
          ? "[&:not(:first-child)]:pt-6 [&:not(:first-child)]:border-t [&:not(:first-child)]:border-[#1c2c4a]/60"
          : "[&:not(:first-child)]:pt-6 [&:not(:first-child)]:border-t [&:not(:first-child)]:border-slate-150"
      )}
    >
      <div
        className={cn(
          "flex items-center justify-between mb-3",
          collapsible && "cursor-pointer select-none group"
        )}
        onClick={handleToggle}
        onKeyDown={(e) => {
          if (collapsible && (e.key === "Enter" || e.key === " ")) {
            e.preventDefault();
            handleToggle();
          }
        }}
        role={collapsible ? "button" : undefined}
        tabIndex={collapsible ? 0 : undefined}
        aria-expanded={collapsible ? isOpen : undefined}
      >
        <div className="flex items-center gap-2">
          {collapsible && (
            <ChevronDown
              className={cn(
                "h-3.5 w-3.5 transition-transform duration-200",
                isDark ? "text-slate-500" : "text-slate-400",
                !isOpen && "-rotate-90"
              )}
            />
          )}
          <h3
            className={cn(
              isDark
                ? "text-[11px] font-bold uppercase tracking-[0.08em] text-slate-400"
                : "text-[13px] font-semibold text-slate-800"
            )}
          >
            {title}
          </h3>
        </div>
        {actions && (
          <div
            className="flex items-center gap-1"
            onClick={(e) => e.stopPropagation()}
          >
            {actions}
          </div>
        )}
      </div>

      <div
        className={cn(
          "transition-all duration-200 overflow-hidden",
          collapsible && !isOpen && "max-h-0 opacity-0",
          (!collapsible || isOpen) && "max-h-[5000px] opacity-100"
        )}
      >
        {children}
      </div>
    </div>
  );
}

DetailSection.displayName = "DetailSection";

// ── DetailField ─────────────────────────────────────────────
// Key-value row with strong label/value contrast.
//
// Light mode: slate-500 muted labels, slate-900 high-contrast values.
// Dark mode: slate-500 labels, slate-200 values.
//
// Includes visible row separators for easy scanning of long records.

interface DetailFieldProps {
  label: string;
  value: React.ReactNode;
  mono?: boolean;
  copyable?: boolean;
  variant?: DrawerVariant;
}

function DetailField({
  label,
  value,
  mono = false,
  copyable = false,
  variant = "light",
}: DetailFieldProps) {
  const [copied, setCopied] = React.useState(false);
  const timeoutRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const isDark = variant === "dark";

  const handleCopy = React.useCallback(async () => {
    if (typeof value !== "string" && typeof value !== "number") return;

    try {
      await navigator.clipboard.writeText(String(value));
      setCopied(true);
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
      timeoutRef.current = setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard API not available
    }
  }, [value]);

  React.useEffect(() => {
    return () => {
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
    };
  }, []);

  const isCopyable =
    copyable && (typeof value === "string" || typeof value === "number");

  return (
    <div
      className={cn(
        "flex items-start justify-between gap-4 py-2.5 first:pt-0 last:pb-0",
        isDark
          ? "border-b border-[#1c2c4a]/40 last:border-0"
          : "border-b border-slate-100 last:border-0"
      )}
    >
      <dt
        className={cn(
          "flex-shrink-0 text-[13px] min-w-[120px]",
          isDark ? "text-slate-500" : "text-slate-500"
        )}
      >
        {label}
      </dt>
      <dd className="flex items-center gap-1.5 text-right min-w-0">
        <span
          className={cn(
            "text-[13px] truncate",
            isDark
              ? mono
                ? "font-mono text-[12px] text-slate-300"
                : "text-slate-200"
              : mono
                ? "font-mono text-[12px] text-slate-700"
                : "text-slate-900 font-medium"
          )}
        >
          {value ?? (
            <span className={isDark ? "text-slate-600" : "text-slate-300"}>
              &mdash;
            </span>
          )}
        </span>
        {isCopyable && (
          <button
            type="button"
            onClick={handleCopy}
            className={cn(
              "inline-flex items-center justify-center flex-shrink-0 rounded p-0.5",
              "transition-colors",
              "focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500",
              isDark
                ? "text-slate-500 hover:text-white"
                : "text-slate-400 hover:text-slate-700"
            )}
            aria-label={copied ? "Copied" : `Copy ${label}`}
          >
            {copied ? (
              <Check className="h-3.5 w-3.5 text-green-500" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
          </button>
        )}
      </dd>
    </div>
  );
}

DetailField.displayName = "DetailField";

// ── Exports ─────────────────────────────────────────────────

export { DetailDrawer, DetailSection, DetailField };
export type {
  DetailDrawerProps,
  DetailSectionProps,
  DetailFieldProps,
  DrawerVariant,
};
