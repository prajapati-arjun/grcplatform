'use client';

import { cn } from '@/lib/utils';
import type { IntegrationCapability } from '@/types/integrations';

// ── Config ────────────────────────────────────────────────────

const CAPABILITY_CONFIG: Record<
  IntegrationCapability,
  { label: string; className: string; dotClass: string }
> = {
  evidence_collection: {
    label: 'Evidence Collection',
    className: 'bg-green-100 text-green-800 border-green-200',
    dotClass: 'bg-green-500',
  },
  control_monitoring: {
    label: 'Control Monitoring',
    className: 'bg-orange-100 text-orange-800 border-orange-200',
    dotClass: 'bg-orange-500',
  },
};

export const ALL_CAPABILITIES: IntegrationCapability[] = [
  'evidence_collection',
  'control_monitoring',
];

export const CAPABILITY_LABELS: Record<IntegrationCapability, string> = {
  evidence_collection: 'Evidence Collection',
  control_monitoring: 'Control Monitoring',
};

// ── Single Badge ──────────────────────────────────────────────

interface CapabilityBadgeProps {
  capability: string;
  className?: string;
}

export function CapabilityBadge({ capability, className }: CapabilityBadgeProps) {
  const config = CAPABILITY_CONFIG[capability as IntegrationCapability] ?? {
    label: capability
      .replace(/_/g, ' ')
      .replace(/\b\w/g, (m) => m.toUpperCase()),
    className: 'bg-slate-100 text-slate-700 border-slate-200',
    dotClass: 'bg-slate-500',
  };
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-medium',
        config.className,
        className
      )}
    >
      <span className={cn('w-1.5 h-1.5 rounded-full flex-shrink-0', config.dotClass)} />
      {config.label}
    </span>
  );
}

// ── Badges List ───────────────────────────────────────────────

interface CapabilityBadgesProps {
  capabilities: string[];
  max?: number;
  className?: string;
}

export function CapabilityBadges({
  capabilities,
  max,
  className,
}: CapabilityBadgesProps) {
  const visible = max ? capabilities.slice(0, max) : capabilities;
  const overflow = max ? capabilities.length - max : 0;

  return (
    <div className={cn('flex flex-wrap gap-1.5', className)}>
      {visible.map((cap) => (
        <CapabilityBadge key={cap} capability={cap} />
      ))}
      {overflow > 0 && (
        <span className="inline-flex items-center rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
          +{overflow} more
        </span>
      )}
    </div>
  );
}
