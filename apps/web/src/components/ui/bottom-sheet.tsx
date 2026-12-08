'use client';

import * as React from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useMediaQuery } from '@/hooks/use-media-query';

// ── Types ───────────────────────────────────────────────────

interface BottomSheetProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  children: React.ReactNode;
  /** Snap points as viewport-height percentages (e.g. [40, 70, 90]). Default: [50, 90] */
  snapPoints?: number[];
}

// ── Constants ───────────────────────────────────────────────

const SWIPE_THRESHOLD = 80; // px needed to dismiss
const MAX_HEIGHT_VH = 90;

// ── Component ───────────────────────────────────────────────

export function BottomSheet({
  open,
  onClose,
  title,
  children,
  snapPoints = [50, MAX_HEIGHT_VH],
}: BottomSheetProps) {
  const isDesktop = useMediaQuery('(min-width: 1024px)');

  // Swipe-to-dismiss state
  const [dragY, setDragY] = React.useState(0);
  const [isDragging, setIsDragging] = React.useState(false);
  const dragStartY = React.useRef(0);
  const contentRef = React.useRef<HTMLDivElement>(null);

  // Current snap index
  const [snapIndex, setSnapIndex] = React.useState(0);

  // Reset state when sheet opens
  React.useEffect(() => {
    if (open) {
      setDragY(0);
      setIsDragging(false);
      setSnapIndex(snapPoints.length - 1);
    }
  }, [open, snapPoints.length]);

  // ── Touch handlers (mobile only) ─────────────────────────

  const handleTouchStart = React.useCallback(
    (e: React.TouchEvent) => {
      if (isDesktop) return;
      dragStartY.current = e.touches[0].clientY;
      setIsDragging(true);
    },
    [isDesktop]
  );

  const handleTouchMove = React.useCallback(
    (e: React.TouchEvent) => {
      if (!isDragging || isDesktop) return;
      const currentY = e.touches[0].clientY;
      const delta = currentY - dragStartY.current;
      // Only allow dragging down
      if (delta > 0) {
        setDragY(delta);
      }
    },
    [isDragging, isDesktop]
  );

  const handleTouchEnd = React.useCallback(() => {
    if (isDesktop) return;
    setIsDragging(false);

    if (dragY > SWIPE_THRESHOLD) {
      onClose();
    }

    setDragY(0);
  }, [dragY, isDesktop, onClose]);

  const currentSnapHeight = snapPoints[snapIndex] ?? MAX_HEIGHT_VH;

  // ── Desktop: centered dialog ──────────────────────────────

  if (isDesktop) {
    return (
      <DialogPrimitive.Root open={open} onOpenChange={(o) => !o && onClose()}>
        <DialogPrimitive.Portal>
          <DialogPrimitive.Overlay
            className={cn(
              'fixed inset-0 z-50 bg-black/50',
              'data-[state=open]:animate-in data-[state=closed]:animate-out',
              'data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0'
            )}
          />
          <DialogPrimitive.Content
            className={cn(
              'fixed left-[50%] top-[50%] z-50 w-full max-w-lg translate-x-[-50%] translate-y-[-50%]',
              'rounded-lg border p-6 shadow-2xl',
              'bg-[var(--theme-popover-bg,#fff)] border-[var(--theme-popover-border,#e2e8f0)] text-[var(--theme-text,#0f172a)]',
              'data-[state=open]:animate-in data-[state=closed]:animate-out',
              'data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0',
              'data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95',
              'data-[state=closed]:slide-out-to-left-1/2 data-[state=closed]:slide-out-to-top-[48%]',
              'data-[state=open]:slide-in-from-left-1/2 data-[state=open]:slide-in-from-top-[48%]'
            )}
          >
            {title && (
              <div className="mb-4 flex items-center justify-between">
                <DialogPrimitive.Title className="text-lg font-semibold leading-none tracking-tight">
                  {title}
                </DialogPrimitive.Title>
                <DialogPrimitive.Close
                  className={cn(
                    'rounded-md p-1.5 transition-colors',
                    'text-slate-400 hover:text-slate-700 hover:bg-slate-100',
                    'dark:text-slate-500 dark:hover:text-white dark:hover:bg-slate-700',
                    'focus:outline-none focus:ring-2 focus:ring-indigo-500/50'
                  )}
                >
                  <X className="h-4 w-4" />
                  <span className="sr-only">Close</span>
                </DialogPrimitive.Close>
              </div>
            )}
            {!title && (
              <DialogPrimitive.Title className="sr-only">Dialog</DialogPrimitive.Title>
            )}
            <div className="max-h-[70vh] overflow-y-auto">{children}</div>
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>
    );
  }

  // ── Mobile: bottom sheet ──────────────────────────────────

  return (
    <DialogPrimitive.Root open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogPrimitive.Portal>
        {/* Backdrop */}
        <DialogPrimitive.Overlay
          className={cn(
            'fixed inset-0 z-50 bg-black/50',
            'data-[state=open]:animate-in data-[state=closed]:animate-out',
            'data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0'
          )}
        />

        {/* Sheet */}
        <DialogPrimitive.Content
          ref={contentRef}
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          className={cn(
            'fixed inset-x-0 bottom-0 z-50',
            'rounded-t-2xl border-t shadow-2xl',
            'bg-[var(--theme-popover-bg,#fff)] border-[var(--theme-popover-border,#e2e8f0)] text-[var(--theme-text,#0f172a)]',
            'data-[state=open]:animate-in data-[state=closed]:animate-out',
            'data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0',
            'data-[state=closed]:slide-out-to-bottom data-[state=open]:slide-in-from-bottom',
            'focus:outline-none'
          )}
          style={{
            maxHeight: `${MAX_HEIGHT_VH}vh`,
            height: `${currentSnapHeight}vh`,
            transform: isDragging ? `translateY(${dragY}px)` : undefined,
            transition: isDragging ? 'none' : 'transform 300ms ease, height 300ms ease',
          }}
        >
          {/* Drag handle */}
          <div className="flex items-center justify-center py-3">
            <div className="h-1.5 w-10 rounded-full bg-slate-300 dark:bg-slate-600" />
          </div>

          {/* Title */}
          {title ? (
            <div className="flex items-center justify-between px-4 pb-3">
              <DialogPrimitive.Title className="text-base font-semibold leading-none tracking-tight">
                {title}
              </DialogPrimitive.Title>
              <DialogPrimitive.Close
                className={cn(
                  'rounded-md p-1.5 transition-colors',
                  'text-slate-400 hover:text-slate-700 hover:bg-slate-100',
                  'dark:text-slate-500 dark:hover:text-white dark:hover:bg-slate-700',
                  'focus:outline-none focus:ring-2 focus:ring-indigo-500/50'
                )}
              >
                <X className="h-4 w-4" />
                <span className="sr-only">Close</span>
              </DialogPrimitive.Close>
            </div>
          ) : (
            <DialogPrimitive.Title className="sr-only">Sheet</DialogPrimitive.Title>
          )}

          {/* Snap point indicators */}
          {snapPoints.length > 1 && (
            <div className="flex items-center justify-center gap-1.5 pb-2">
              {snapPoints.map((_, idx) => (
                <button
                  key={idx}
                  type="button"
                  aria-label={`Snap to ${snapPoints[idx]}%`}
                  onClick={() => setSnapIndex(idx)}
                  className={cn(
                    'h-1 w-6 rounded-full transition-colors',
                    idx === snapIndex
                      ? 'bg-slate-500 dark:bg-slate-300'
                      : 'bg-slate-200 dark:bg-slate-700'
                  )}
                />
              ))}
            </div>
          )}

          {/* Content */}
          <div className="flex-1 overflow-y-auto overscroll-contain px-4 pb-6">
            {children}
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
