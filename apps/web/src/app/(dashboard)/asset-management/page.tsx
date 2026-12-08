'use client';

import Link from 'next/link';
import {
  Layers, Server, AlertCircle, Clock, UserX, EyeOff,
  Shield, FileX, Archive, ShieldAlert,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { StatCard } from '@/components/ui/stat-card';
import { useAssetMetrics } from '@/hooks/api';
import { ASSET_TYPE_LABELS, ASSET_TYPE_SLUGS, type AssetType } from '@/types/api';

// ── Type → URL slug (reverse of ASSET_TYPE_SLUGS) ─────────────────────────

const TYPE_TO_SLUG = Object.fromEntries(
  Object.entries(ASSET_TYPE_SLUGS).map(([slug, type]) => [type, slug]),
) as Partial<Record<AssetType, string>>;

// ── Breakdown row ──────────────────────────────────────────────────────────

function BreakdownRow({
  label, count, max, href, color = 'bg-primary',
}: {
  label: string;
  count: number;
  max: number;
  href?: string;
  color?: string;
}) {
  const pct = max > 0 ? Math.round((count / max) * 100) : 0;

  const inner = (
    <div className="flex items-center gap-3 py-1.5 px-1">
      <span className="w-40 truncate text-sm text-foreground shrink-0">{label}</span>
      <div className="flex-1 h-1.5 bg-muted rounded-full overflow-hidden">
        <div className={cn('h-full rounded-full', color)} style={{ width: `${pct}%` }} />
      </div>
      <span className="w-7 text-right text-sm tabular-nums text-foreground shrink-0">{count}</span>
      <span className="w-9 text-right text-xs tabular-nums text-muted-foreground shrink-0">{pct}%</span>
    </div>
  );

  if (href) {
    return (
      <Link href={href} className="block -mx-1 rounded hover:bg-muted/60 transition-colors">
        {inner}
      </Link>
    );
  }
  return <div className="-mx-1">{inner}</div>;
}

// ── Section card ───────────────────────────────────────────────────────────

function SectionCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-border bg-card p-4 shadow-sm">
      <h3 className="text-sm font-semibold mb-3 text-foreground">{title}</h3>
      <div>{children}</div>
    </div>
  );
}

// ── Empty breakdown ────────────────────────────────────────────────────────

function EmptyBreakdown() {
  return <p className="text-sm text-muted-foreground py-2">No data</p>;
}

// ── Status colors ──────────────────────────────────────────────────────────

const STATUS_COLOR: Record<string, string> = {
  ACTIVE:               'bg-green-500',
  IN_SERVICE:           'bg-blue-500',
  DRAFT:                'bg-gray-400',
  MAINTENANCE:          'bg-yellow-500',
  SUSPENDED:            'bg-orange-500',
  DECOMMISSION_PLANNED: 'bg-pink-500',
  RETIRED:              'bg-red-500',
  ARCHIVED:             'bg-slate-400',
};

const ENV_COLOR: Record<string, string> = {
  PRODUCTION:  'bg-red-500',
  UAT:         'bg-orange-500',
  TEST:        'bg-yellow-500',
  DEVELOPMENT: 'bg-green-500',
};

const CLASS_COLOR: Record<string, string> = {
  PUBLIC:            'bg-green-500',
  INTERNAL:          'bg-blue-500',
  CONFIDENTIAL:      'bg-yellow-500',
  RESTRICTED:        'bg-orange-500',
  HIGHLY_RESTRICTED: 'bg-red-600',
};

// ── Page ───────────────────────────────────────────────────────────────────

export default function AssetManagementPage() {
  const { data: metrics, isLoading } = useAssetMetrics();

  // Metrics always defined due to fallbackData; use ?? 0 as type safety
  const m = metrics ?? {
    total: 0, active: 0, retired: 0, archived: 0,
    criticalData: 0, withoutOwners: 0, withoutRisks: 0,
    withoutControls: 0, withoutPolicies: 0, pendingReview: 0, ignored: 0,
    byType: {}, byStatus: {}, bySource: {}, byEnvironment: {}, byClassification: {},
  };

  const sorted = (obj: Record<string, number>) =>
    Object.entries(obj).sort(([, a], [, b]) => b - a);

  const byType   = sorted(m.byType);
  const byStatus = sorted(m.byStatus);
  const bySource = sorted(m.bySource);
  const byEnv    = sorted(m.byEnvironment);
  const byClass  = sorted(m.byClassification);

  const top = (arr: [string, number][]) => arr[0]?.[1] ?? 1;

  return (
    <div className="p-6 space-y-6">
      {/* ── Header ── */}
      <div>
        <h1 className="text-xl font-semibold">Asset Inventory</h1>
        <p className="text-sm text-muted-foreground mt-0.5">
          Overview of all assets across your environment
        </p>
      </div>

      {/* ── Primary KPIs ── */}
      <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3">
        <StatCard
          label="Total Assets"
          value={isLoading ? '—' : m.total}
          icon={<Layers className="w-5 h-5 text-slate-500" />}
        />
        <StatCard
          label="Active"
          value={isLoading ? '—' : m.active}
          icon={<Server className="w-5 h-5 text-green-500" />}
          iconClassName="bg-green-50 dark:bg-green-900/20"
          description={m.total > 0 ? `${Math.round((m.active / m.total) * 100)}% of total` : undefined}
        />
        <StatCard
          label="Critical Data"
          value={isLoading ? '—' : m.criticalData}
          icon={<AlertCircle className="w-5 h-5 text-red-500" />}
          iconClassName="bg-red-50 dark:bg-red-900/20"
          description="Assets with sensitive data"
        />
        <StatCard
          label="Pending Review"
          value={isLoading ? '—' : m.pendingReview}
          icon={<Clock className="w-5 h-5 text-amber-500" />}
          iconClassName="bg-amber-50 dark:bg-amber-900/20"
          description="Review date overdue"
        />
        <StatCard
          label="No Owner"
          value={isLoading ? '—' : m.withoutOwners}
          icon={<UserX className="w-5 h-5 text-orange-500" />}
          iconClassName="bg-orange-50 dark:bg-orange-900/20"
          description="Missing ownership"
        />
        <StatCard
          label="Ignored"
          value={isLoading ? '—' : m.ignored}
          icon={<EyeOff className="w-5 h-5 text-slate-400" />}
          description="Excluded from reporting"
        />
      </div>

      {/* ── GRC Coverage Gaps ── */}
      <div>
        <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider mb-3">
          GRC Coverage Gaps
        </h2>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <StatCard
            label="Without Risks"
            value={isLoading ? '—' : m.withoutRisks}
            icon={<ShieldAlert className="w-5 h-5 text-yellow-500" />}
            iconClassName="bg-yellow-50 dark:bg-yellow-900/20"
            description="No risk linked"
          />
          <StatCard
            label="Without Controls"
            value={isLoading ? '—' : m.withoutControls}
            icon={<Shield className="w-5 h-5 text-blue-500" />}
            iconClassName="bg-blue-50 dark:bg-blue-900/20"
            description="No control linked"
          />
          <StatCard
            label="Without Policies"
            value={isLoading ? '—' : m.withoutPolicies}
            icon={<FileX className="w-5 h-5 text-purple-500" />}
            iconClassName="bg-purple-50 dark:bg-purple-900/20"
            description="No policy linked"
          />
          <StatCard
            label="Retired / Archived"
            value={isLoading ? '—' : m.retired + m.archived}
            icon={<Archive className="w-5 h-5 text-slate-400" />}
            description={`${m.retired} retired · ${m.archived} archived`}
          />
        </div>
      </div>

      {/* ── Breakdown sections ── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* By Asset Type */}
        <SectionCard title="By Asset Type">
          {byType.length === 0 ? <EmptyBreakdown /> : byType.map(([type, count]) => {
            const label = ASSET_TYPE_LABELS[type as AssetType] ?? type.replace(/_/g, ' ');
            const slug  = TYPE_TO_SLUG[type as AssetType];
            return (
              <BreakdownRow
                key={type}
                label={label}
                count={count}
                max={top(byType)}
                href={slug ? `/asset-management/${slug}` : undefined}
                color="bg-primary"
              />
            );
          })}
        </SectionCard>

        {/* By Source */}
        <SectionCard title="By Source">
          {bySource.length === 0 ? <EmptyBreakdown /> : bySource.map(([src, count]) => (
            <BreakdownRow
              key={src}
              label={src}
              count={count}
              max={top(bySource)}
              color="bg-sky-500"
            />
          ))}
        </SectionCard>

        {/* By Status */}
        <SectionCard title="By Status">
          {byStatus.length === 0 ? <EmptyBreakdown /> : byStatus.map(([status, count]) => (
            <BreakdownRow
              key={status}
              label={status.replace(/_/g, ' ')}
              count={count}
              max={top(byStatus)}
              color={STATUS_COLOR[status] ?? 'bg-muted-foreground'}
            />
          ))}
        </SectionCard>

        {/* By Environment */}
        <SectionCard title="By Environment">
          {byEnv.length === 0 ? <EmptyBreakdown /> : byEnv.map(([env, count]) => (
            <BreakdownRow
              key={env}
              label={env.replace(/_/g, ' ')}
              count={count}
              max={top(byEnv)}
              color={ENV_COLOR[env] ?? 'bg-primary'}
            />
          ))}
        </SectionCard>

        {/* By Classification — only show if there's data */}
        {byClass.length > 0 && (
          <SectionCard title="By Classification">
            {byClass.map(([cls, count]) => (
              <BreakdownRow
                key={cls}
                label={cls.replace(/_/g, ' ')}
                count={count}
                max={top(byClass)}
                color={CLASS_COLOR[cls] ?? 'bg-primary'}
              />
            ))}
          </SectionCard>
        )}
      </div>
    </div>
  );
}
