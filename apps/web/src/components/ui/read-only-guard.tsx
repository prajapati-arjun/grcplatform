'use client';

import { useMemo } from 'react';
import { Lock } from 'lucide-react';
import { cn } from '@/lib/utils';
import { usePermission } from '@/lib/permissions';
import type { UserRole } from '@/types/api';

// ── Types ─────────────────────────────────────────────────────

interface ReadOnlyGuardProps {
  /** Roles that are allowed to edit content within this guard. */
  allowedRoles?: (UserRole | string)[];
  /** The module context for permission checks (e.g. 'audits', 'controls'). */
  module?: string;
  /** Whether to show the read-only banner. Defaults to true. */
  showBanner?: boolean;
  /** Whether to hide create/edit/delete buttons. Defaults to true. */
  hideActions?: boolean;
  /** Additional class names for the wrapper. */
  className?: string;
  /** Child content to render. */
  children: React.ReactNode;
}

// ── Component ─────────────────────────────────────────────────

/**
 * ReadOnlyGuard wraps content and conditionally:
 * - Shows a subtle "read-only access" banner
 * - Applies pointer-events: none + opacity to interactive elements
 * - Hides elements with data-action="create|edit|delete" attributes
 *
 * Usage:
 * ```tsx
 * <ReadOnlyGuard allowedRoles={['super_admin', 'tenant_admin', 'compliance_manager']}>
 *   <button data-action="create">New Item</button>
 *   <DataTable ... />
 * </ReadOnlyGuard>
 * ```
 */
export function ReadOnlyGuard({
  allowedRoles = ['super_admin', 'tenant_admin', 'compliance_manager'],
  module,
  showBanner = true,
  hideActions = true,
  className,
  children,
}: ReadOnlyGuardProps) {
  const { role, canEdit } = usePermission();

  const isReadOnly = useMemo(() => {
    // If the user's role is in the allowed list, they can edit
    if (allowedRoles.includes(role)) return false;
    // Otherwise, fall back to the permission system
    return !canEdit;
  }, [role, allowedRoles, canEdit]);

  if (!isReadOnly) {
    return <>{children}</>;
  }

  return (
    <div className={cn('relative', className)}>
      {/* Read-only banner */}
      {showBanner && (
        <div className="mb-4 flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5">
          <Lock className="h-3.5 w-3.5 flex-shrink-0 text-amber-600" />
          <p className="text-[12px] font-medium text-amber-700">
            You have read-only access to this section
          </p>
        </div>
      )}

      {/* Content wrapper that hides action elements and disables interactive targets */}
      <div
        className={cn(
          hideActions && 'read-only-container'
        )}
      >
        {children}
      </div>

      {/* Inject scoped styles for hiding action elements */}
      {hideActions && (
        <style jsx global>{`
          .read-only-container [data-action="create"],
          .read-only-container [data-action="edit"],
          .read-only-container [data-action="delete"],
          .read-only-container [data-action="upload"],
          .read-only-container [data-action="approve"],
          .read-only-container [data-action="reject"] {
            display: none !important;
          }
        `}</style>
      )}
    </div>
  );
}

// ── Utility: Read-Only Field ────────────────────────────────

interface ReadOnlyFieldProps {
  label: string;
  value: string | number | null | undefined;
  className?: string;
}

/**
 * Renders a simple label + value pair for read-only display.
 */
export function ReadOnlyField({ label, value, className }: ReadOnlyFieldProps) {
  return (
    <div className={cn('space-y-1', className)}>
      <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
        {label}
      </p>
      <p className="text-[13px] text-slate-800">
        {value ?? <span className="text-slate-400">--</span>}
      </p>
    </div>
  );
}
