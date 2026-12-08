'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Users,
  ShieldCheck,
  ShieldAlert,
  Lock,
  Clock,
  CheckCircle2,
  AlertTriangle,
  TrendingUp,
  UserCheck,
  Key,
  Activity,
  ChevronRight,
  RefreshCw,
  Eye,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useUIStore } from '@/stores/ui-store';
import { useIamDashboard } from '@/hooks/api/use-iam';

// ── Stat Card ─────────────────────────────────────────────────

function StatCard({
  title,
  value,
  icon: Icon,
  trend,
  variant = 'default',
  href,
}: {
  title: string;
  value: string | number;
  icon: React.ElementType;
  trend?: string;
  variant?: 'default' | 'success' | 'warning' | 'danger' | 'info';
  href?: string;
}) {
  const variantCls: Record<string, string> = {
    default: 'bg-white border-slate-200',
    success: 'bg-green-50 border-green-200',
    warning: 'bg-orange-50 border-orange-200',
    danger:  'bg-red-50 border-red-200',
    info:    'bg-indigo-50 border-indigo-200',
  };
  const iconCls: Record<string, string> = {
    default: 'text-slate-500 bg-slate-100',
    success: 'text-green-600 bg-green-100',
    warning: 'text-orange-600 bg-orange-100',
    danger:  'text-red-600 bg-red-100',
    info:    'text-indigo-600 bg-indigo-100',
  };
  const valueCls: Record<string, string> = {
    default: 'text-slate-800',
    success: 'text-green-700',
    warning: 'text-orange-700',
    danger:  'text-red-700',
    info:    'text-indigo-700',
  };

  const Card = href ? Link : 'div';

  return (
    <Card
      href={href as any}
      className={cn(
        'rounded-xl border p-5 flex items-start gap-4',
        variantCls[variant],
        href && 'hover:shadow-md transition-shadow cursor-pointer',
      )}
    >
      <div className={cn('p-2.5 rounded-lg flex-shrink-0', iconCls[variant])}>
        <Icon className="w-5 h-5" />
      </div>
      <div className="min-w-0">
        <p className={cn('text-2xl font-bold', valueCls[variant])}>{value}</p>
        <p className="text-sm text-slate-500 font-medium mt-0.5">{title}</p>
        {trend && <p className="text-xs text-slate-400 mt-1">{trend}</p>}
      </div>
      {href && <ChevronRight className="w-4 h-4 text-slate-400 ml-auto mt-1 flex-shrink-0" />}
    </Card>
  );
}

// ── Security Score Meter ──────────────────────────────────────

function SecurityScoreMeter({ percent }: { percent: number }) {
  const color = percent >= 80 ? 'text-green-600' : percent >= 60 ? 'text-orange-600' : 'text-red-600';
  const fill  = percent >= 80 ? '#16a34a' : percent >= 60 ? '#ea580c' : '#dc2626';

  return (
    <div className="flex flex-col items-center gap-2">
      <div className="relative w-32 h-32">
        <svg viewBox="0 0 100 100" className="w-full h-full -rotate-90">
          <circle cx="50" cy="50" r="40" fill="none" stroke="#e2e8f0" strokeWidth="10" />
          <circle
            cx="50" cy="50" r="40"
            fill="none"
            stroke={fill}
            strokeWidth="10"
            strokeDasharray={`${percent * 2.513} 251.3`}
            strokeLinecap="round"
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className={cn('text-2xl font-bold', color)}>{percent}%</span>
          <span className="text-xs text-slate-400">MFA</span>
        </div>
      </div>
      <p className="text-sm text-slate-600 font-medium">MFA Coverage</p>
    </div>
  );
}

// ── Quick Action Card ─────────────────────────────────────────

function QuickAction({
  icon: Icon,
  label,
  description,
  href,
  badge,
}: {
  icon: React.ElementType;
  label: string;
  description: string;
  href: string;
  badge?: number;
}) {
  return (
    <Link
      href={href}
      className="flex items-start gap-3 p-4 rounded-xl border border-slate-200 bg-white hover:shadow-md hover:border-indigo-200 transition-all group"
    >
      <div className="p-2 rounded-lg bg-indigo-50 text-indigo-600 group-hover:bg-indigo-100 flex-shrink-0">
        <Icon className="w-4 h-4" />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <p className="text-sm font-semibold text-slate-800">{label}</p>
          {badge != null && badge > 0 && (
            <span className="text-xs font-bold px-1.5 py-0.5 rounded-full bg-red-100 text-red-700">
              {badge}
            </span>
          )}
        </div>
        <p className="text-xs text-slate-400 mt-0.5 truncate">{description}</p>
      </div>
      <ChevronRight className="w-4 h-4 text-slate-300 group-hover:text-indigo-400 ml-auto mt-1 flex-shrink-0" />
    </Link>
  );
}

// ── Status Distribution Bar ───────────────────────────────────

function StatusBar({
  items,
}: {
  items: Array<{ label: string; count: number; color: string }>;
}) {
  const total = items.reduce((s, i) => s + i.count, 0);
  if (total === 0) return null;

  return (
    <div className="space-y-2">
      <div className="flex h-3 rounded-full overflow-hidden gap-0.5">
        {items.map((item) => (
          <div
            key={item.label}
            style={{ width: `${(item.count / total) * 100}%` }}
            className={cn('h-full', item.color)}
            title={`${item.label}: ${item.count}`}
          />
        ))}
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1">
        {items.map((item) => (
          <div key={item.label} className="flex items-center gap-1.5">
            <div className={cn('w-2.5 h-2.5 rounded-sm flex-shrink-0', item.color)} />
            <span className="text-xs text-slate-500">
              {item.label} <span className="font-semibold text-slate-700">{item.count}</span>
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

// ── Page ──────────────────────────────────────────────────────

export default function IamDashboardPage() {
  const { setBreadcrumbs } = useUIStore();
  const { data: stats, isLoading, isError, refetch, isFetching } = useIamDashboard();

  useEffect(() => {
    setBreadcrumbs([
      { label: 'Admin', href: '/admin' },
      { label: 'IAM', href: '/admin/iam' },
    ]);
  }, [setBreadcrumbs]);

  // Fallback demo data when API is offline
  const s = stats ?? {
    users: {
      total: 127,
      active: 112,
      suspended: 3,
      locked: 2,
      pendingApproval: 5,
      offboarded: 5,
      mfaEnabled: 98,
      mfaPercent: 77,
    },
    approvals: { pending: 4 },
    accessReviews: { open: 2 },
    security: { recentLogins: 34, failedLogins24h: 7, passwordExpiring: 12 },
  };

  return (
    <div className="max-w-[1400px] space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="heading-1">Identity & Access Management</h1>
          <p className="text-sm text-slate-500 mt-1">
            Centralized user lifecycle, RBAC, approvals, and security posture
            {isError && ' · offline preview'}
          </p>
        </div>
        <button
          onClick={() => void refetch()}
          disabled={isFetching}
          className="btn btn-secondary gap-2 text-sm h-9"
        >
          <RefreshCw className={cn('w-4 h-4', isFetching && 'animate-spin')} />
          Refresh
        </button>
      </div>

      {/* Primary KPI grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <StatCard
          title="Total Users"
          value={isLoading ? '—' : s.users.total}
          icon={Users}
          href="/admin/users"
          variant="default"
        />
        <StatCard
          title="Active"
          value={isLoading ? '—' : s.users.active}
          icon={CheckCircle2}
          href="/admin/users?status=ACTIVE"
          variant="success"
        />
        <StatCard
          title="Suspended"
          value={isLoading ? '—' : s.users.suspended}
          icon={ShieldAlert}
          href="/admin/users?status=SUSPENDED"
          variant="warning"
        />
        <StatCard
          title="Locked"
          value={isLoading ? '—' : s.users.locked}
          icon={Lock}
          href="/admin/users?status=LOCKED"
          variant="danger"
        />
        <StatCard
          title="Pending Approval"
          value={isLoading ? '—' : s.users.pendingApproval}
          icon={Clock}
          href="/admin/users?status=PENDING_APPROVAL"
          variant={s.users.pendingApproval > 0 ? 'warning' : 'default'}
        />
        <StatCard
          title="Offboarded"
          value={isLoading ? '—' : s.users.offboarded}
          icon={UserCheck}
          href="/admin/users?status=OFFBOARDED"
          variant="default"
        />
      </div>

      {/* Middle row: Security posture + Status breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* MFA coverage meter */}
        <div className="card p-5 flex flex-col items-center justify-center gap-4">
          <SecurityScoreMeter percent={isLoading ? 0 : s.users.mfaPercent} />
          <div className="w-full space-y-1.5 text-center">
            <p className="text-sm font-semibold text-slate-800">
              {isLoading ? '—' : s.users.mfaEnabled} of {isLoading ? '—' : s.users.total} users
            </p>
            <p className="text-xs text-slate-400">have MFA enabled</p>
            {!isLoading && s.users.mfaPercent < 100 && (
              <div className="mt-2 px-3 py-2 bg-orange-50 border border-orange-200 rounded-lg">
                <p className="text-xs text-orange-700 font-medium">
                  {s.users.total - s.users.mfaEnabled} users need MFA
                </p>
              </div>
            )}
          </div>
        </div>

        {/* User status distribution */}
        <div className="card p-5 space-y-4">
          <h3 className="text-sm font-semibold text-slate-700">User Status Distribution</h3>
          {isLoading ? (
            <div className="h-24 bg-slate-100 rounded animate-pulse" />
          ) : (
            <StatusBar
              items={[
                { label: 'Active',     count: s.users.active,          color: 'bg-green-500' },
                { label: 'Pending',    count: s.users.pendingApproval, color: 'bg-yellow-400' },
                { label: 'Suspended',  count: s.users.suspended,       color: 'bg-orange-400' },
                { label: 'Locked',     count: s.users.locked,          color: 'bg-red-500' },
                { label: 'Offboarded', count: s.users.offboarded,      color: 'bg-slate-400' },
              ]}
            />
          )}
          <Link
            href="/admin/users"
            className="flex items-center gap-1 text-xs text-indigo-600 hover:underline mt-2"
          >
            <Eye className="w-3.5 h-3.5" /> View all users
          </Link>
        </div>

        {/* Security alerts */}
        <div className="card p-5 space-y-3">
          <h3 className="text-sm font-semibold text-slate-700">Security Signals (24h)</h3>
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Activity className="w-4 h-4 text-green-500" />
                <span className="text-sm text-slate-600">Successful logins</span>
              </div>
              <span className="text-sm font-bold text-slate-800">
                {isLoading ? '—' : s.security.recentLogins}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-red-500" />
                <span className="text-sm text-slate-600">Failed logins</span>
              </div>
              <span className={cn(
                'text-sm font-bold',
                !isLoading && s.security.failedLogins24h > 10 ? 'text-red-700' : 'text-slate-800',
              )}>
                {isLoading ? '—' : s.security.failedLogins24h}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Key className="w-4 h-4 text-orange-500" />
                <span className="text-sm text-slate-600">Passwords expiring soon</span>
              </div>
              <span className={cn(
                'text-sm font-bold',
                !isLoading && s.security.passwordExpiring > 0 ? 'text-orange-700' : 'text-slate-800',
              )}>
                {isLoading ? '—' : s.security.passwordExpiring}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-indigo-500" />
                <span className="text-sm text-slate-600">Open access reviews</span>
              </div>
              <span className="text-sm font-bold text-slate-800">
                {isLoading ? '—' : s.accessReviews.open}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Quick Actions */}
      <div>
        <h2 className="text-sm font-semibold text-slate-500 uppercase tracking-wider mb-3">
          Administration
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <QuickAction
            icon={Users}
            label="User Directory"
            description="Search, filter, and manage all platform users"
            href="/admin/users"
          />
          <QuickAction
            icon={ShieldCheck}
            label="Roles & Permissions"
            description="Manage RBAC roles and permission matrix"
            href="/admin/roles"
          />
          <QuickAction
            icon={CheckCircle2}
            label="Approval Inbox"
            description="Review pending user provisioning requests"
            href="/admin/approvals"
            badge={isLoading ? undefined : s.approvals.pending}
          />
          <QuickAction
            icon={Eye}
            label="Access Reviews"
            description="Periodic user-access certification campaigns"
            href="/admin/access-reviews"
            badge={isLoading ? undefined : s.accessReviews.open}
          />
          <QuickAction
            icon={Users}
            label="Departments"
            description="Manage org structure and reporting hierarchy"
            href="/admin/departments"
          />
          <QuickAction
            icon={Key}
            label="Password & Session Policy"
            description="Configure org-wide security requirements"
            href="/admin/iam/security"
          />
        </div>
      </div>
    </div>
  );
}
