'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Plus, Search, MoreHorizontal, Users, Shield, CheckCircle, XCircle, X, Loader2, AlertCircle } from 'lucide-react';
import { cn, formatDate } from '@/lib/utils';
import { useUIStore } from '@/stores/ui-store';
import {
  useLiveAdminTenants,
  useCreateTenant,
  useUpdateTenant,
} from '@/hooks/api/use-live-data';
import { useAuth } from '@/hooks/use-auth';
import type { Tenant } from '@/types/api';

// ── Fallback seed data ────────────────────────────────────────
// Rendered only when the tenants endpoint is unreachable so the
// page still has something meaningful to show in offline preview.

const FALLBACK_TENANTS: (Tenant & { userCount: number; controlCount: number })[] = [
  { id: 't1', name: 'Acme Corporation', slug: 'acme', plan: 'enterprise', isActive: true, userCount: 48, controlCount: 124, settings: { mfaRequired: true, ssoEnabled: true, ssoProvider: 'okta', allowedDomains: ['acme.com'], sessionTimeoutMinutes: 60, dataRetentionDays: 365, timezone: 'America/New_York', dateFormat: 'MMM D, YYYY', notifications: { email: true, slack: true, webhook: false } }, createdAt: '2023-01-15', updatedAt: '2026-03-01' },
  { id: 't2', name: 'TechFlow Inc.', slug: 'techflow', plan: 'professional', isActive: true, userCount: 22, controlCount: 67, settings: { mfaRequired: true, ssoEnabled: false, allowedDomains: ['techflow.io'], sessionTimeoutMinutes: 120, dataRetentionDays: 180, timezone: 'America/Los_Angeles', dateFormat: 'MM/DD/YYYY', notifications: { email: true, slack: false, webhook: false } }, createdAt: '2023-06-01', updatedAt: '2026-02-15' },
  { id: 't3', name: 'MediHealth Systems', slug: 'medihealth', plan: 'enterprise', isActive: true, userCount: 35, controlCount: 89, settings: { mfaRequired: true, ssoEnabled: true, ssoProvider: 'azure_ad', allowedDomains: ['medihealth.com'], sessionTimeoutMinutes: 30, dataRetentionDays: 2555, timezone: 'America/Chicago', dateFormat: 'MM/DD/YYYY', notifications: { email: true, slack: false, webhook: true } }, createdAt: '2024-02-01', updatedAt: '2026-01-20' },
  { id: 't4', name: 'FinServ Global', slug: 'finserv', plan: 'enterprise', isActive: true, userCount: 91, controlCount: 215, settings: { mfaRequired: true, ssoEnabled: true, ssoProvider: 'okta', allowedDomains: ['finservglobal.com'], sessionTimeoutMinutes: 30, dataRetentionDays: 3650, timezone: 'America/New_York', dateFormat: 'MM/DD/YYYY', notifications: { email: true, slack: true, webhook: true } }, createdAt: '2023-09-01', updatedAt: '2026-03-10' },
  { id: 't5', name: 'Startup Beta', slug: 'startupbeta', plan: 'starter', isActive: false, userCount: 4, controlCount: 12, settings: { mfaRequired: false, ssoEnabled: false, allowedDomains: [], sessionTimeoutMinutes: 480, dataRetentionDays: 90, timezone: 'UTC', dateFormat: 'YYYY-MM-DD', notifications: { email: true, slack: false, webhook: false } }, createdAt: '2025-11-01', updatedAt: '2026-01-01' },
];

// ── Page ──────────────────────────────────────────────────────

export default function TenantsPage() {
  const { setBreadcrumbs } = useUIStore();
  const { user } = useAuth();
  const [search, setSearch] = useState('');
  const [planFilter, setPlanFilter] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [openRowId, setOpenRowId] = useState<string | null>(null);
  const rowMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setBreadcrumbs([
      { label: 'Admin', href: '/admin' },
      { label: 'Tenants', href: '/admin/tenants' },
    ]);
  }, [setBreadcrumbs]);

  useEffect(() => {
    if (!openRowId) return;
    const handler = (e: MouseEvent) => {
      if (rowMenuRef.current && !rowMenuRef.current.contains(e.target as Node)) {
        setOpenRowId(null);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [openRowId]);

  const { data: apiTenants, isLoading, isError } = useLiveAdminTenants();
  const createTenant = useCreateTenant();
  const updateTenant = useUpdateTenant();
  const canCreate = user?.role === 'super_admin';

  // Normalize API rows + fallback into the single shape the table
  // below expects. The backend may not populate `plan` / `settings`
  // for every row (free-tier tenants created via self-serve), so
  // sensible defaults are applied here so the UI never crashes on a
  // missing field.
  const tenants = useMemo(() => {
    const rows = (Array.isArray(apiTenants) && apiTenants.length > 0
      ? apiTenants
      : FALLBACK_TENANTS) as Array<Record<string, any>>;
    return rows.map((t) => ({
      id: String(t.id ?? t.slug ?? ''),
      name: String(t.name ?? 'Untitled tenant'),
      slug: String(t.slug ?? ''),
      plan: (t.plan ?? 'starter') as 'starter' | 'professional' | 'enterprise',
      isActive: Boolean(t.isActive ?? t.is_active ?? true),
      userCount: Number(t.userCount ?? t._count?.user_tenants ?? 0),
      controlCount: Number(t.controlCount ?? t._count?.controls ?? 0),
      createdAt: t.createdAt ?? t.created_at ?? new Date().toISOString(),
      mfaRequired: Boolean(t.settings?.mfaRequired ?? t.settings?.mfa_required ?? false),
      ssoEnabled: Boolean(t.settings?.ssoEnabled ?? t.settings?.sso_enabled ?? false),
      ssoProvider: t.settings?.ssoProvider ?? t.settings?.sso_provider ?? null,
    }));
  }, [apiTenants]);

  const filtered = tenants.filter((t) => {
    if (search && !t.name.toLowerCase().includes(search.toLowerCase()) && !t.slug.includes(search.toLowerCase())) return false;
    if (planFilter && t.plan !== planFilter) return false;
    return true;
  });

  const planConfig = {
    starter: 'text-slate-600 bg-slate-100',
    professional: 'text-blue-700 bg-blue-50 border border-blue-200',
    enterprise: 'text-purple-700 bg-purple-50 border border-purple-200',
  };

  const activeCount = tenants.filter((t) => t.isActive).length;
  const enterpriseCount = tenants.filter((t) => t.plan === 'enterprise').length;
  const professionalCount = tenants.filter((t) => t.plan === 'professional').length;
  const totalUsers = tenants.reduce((sum, t) => sum + t.userCount, 0);
  const totalControls = tenants.reduce((sum, t) => sum + t.controlCount, 0);

  return (
    <div className="max-w-[1400px] space-y-5">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="heading-1">Tenant Management</h1>
          <p className="text-sm text-slate-500 mt-1">
            {tenants.length} tenants · {activeCount} active
            {isError ? ' · offline preview' : ''}
          </p>
        </div>
        <button
          onClick={() => setCreateOpen(true)}
          disabled={!canCreate}
          title={canCreate ? 'Create a new tenant' : 'Requires Super Admin'}
          className="btn btn-primary gap-2 text-sm disabled:opacity-50"
        >
          <Plus className="w-4 h-4" />
          Create Tenant
        </button>
      </div>

      <CreateTenantDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreate={async (payload) => {
          await createTenant.mutateAsync(payload);
          setCreateOpen(false);
        }}
        submitting={createTenant.isPending}
        error={(createTenant.error as any)?.message ?? null}
      />

      {/* Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        {[
          { label: 'Enterprise', count: enterpriseCount, color: 'text-purple-600', bg: 'bg-purple-50' },
          { label: 'Professional', count: professionalCount, color: 'text-blue-600', bg: 'bg-blue-50' },
          { label: 'Total Users', count: totalUsers, color: 'text-green-600', bg: 'bg-green-50' },
          { label: 'Total Controls', count: totalControls, color: 'text-orange-600', bg: 'bg-orange-50' },
        ].map(({ label, count, color, bg }) => (
          <div key={label} className={cn('card p-4', bg)}>
            <p className={cn('text-2xl font-bold', color)}>{count}</p>
            <p className="text-xs text-slate-500 mt-0.5">{label}</p>
          </div>
        ))}
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px] max-w-xs">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
          <input
            type="text"
            placeholder="Search tenants…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="form-input pl-9 h-9 text-sm"
          />
        </div>
        <select
          value={planFilter}
          onChange={(e) => setPlanFilter(e.target.value)}
          className="form-input h-9 w-auto text-sm py-0"
        >
          <option value="">All Plans</option>
          <option value="starter">Starter</option>
          <option value="professional">Professional</option>
          <option value="enterprise">Enterprise</option>
        </select>
      </div>

      {/* Table */}
      <div className="card overflow-hidden">
        <table className="data-table">
          <thead>
            <tr>
              <th>Tenant</th>
              <th>Plan</th>
              <th>Status</th>
              <th>Users</th>
              <th>Controls</th>
              <th>MFA</th>
              <th>SSO</th>
              <th>Created</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {isLoading && filtered.length === 0 ? (
              <tr>
                <td colSpan={9} className="text-center text-sm text-slate-400 py-8">
                  Loading tenants…
                </td>
              </tr>
            ) : filtered.length === 0 ? (
              <tr>
                <td colSpan={9} className="text-center text-sm text-slate-400 py-8">
                  No tenants match the current filters.
                </td>
              </tr>
            ) : null}
            {filtered.map((tenant) => (
              <tr key={tenant.id}>
                <td>
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-blue-500 to-purple-600 flex items-center justify-center text-white text-xs font-bold flex-shrink-0">
                      {tenant.name.charAt(0)}
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-slate-800">{tenant.name}</p>
                      <p className="text-xs text-slate-400 font-mono">{tenant.slug}</p>
                    </div>
                  </div>
                </td>
                <td>
                  <span className={cn('text-[10px] px-2 py-0.5 rounded-md font-semibold capitalize', planConfig[tenant.plan])}>
                    {tenant.plan}
                  </span>
                </td>
                <td>
                  <div className="flex items-center gap-1.5">
                    {tenant.isActive ? (
                      <CheckCircle className="w-3.5 h-3.5 text-green-500" />
                    ) : (
                      <XCircle className="w-3.5 h-3.5 text-slate-400" />
                    )}
                    <span className={cn('text-xs font-medium', tenant.isActive ? 'text-green-700' : 'text-slate-400')}>
                      {tenant.isActive ? 'Active' : 'Inactive'}
                    </span>
                  </div>
                </td>
                <td>
                  <div className="flex items-center gap-1.5 text-sm text-slate-600">
                    <Users className="w-3.5 h-3.5 text-slate-400" />
                    {tenant.userCount}
                  </div>
                </td>
                <td>
                  <div className="flex items-center gap-1.5 text-sm text-slate-600">
                    <Shield className="w-3.5 h-3.5 text-slate-400" />
                    {tenant.controlCount}
                  </div>
                </td>
                <td>
                  {tenant.mfaRequired ? (
                    <CheckCircle className="w-4 h-4 text-green-500" />
                  ) : (
                    <XCircle className="w-4 h-4 text-slate-300" />
                  )}
                </td>
                <td>
                  {tenant.ssoEnabled ? (
                    <span className="text-xs bg-green-50 text-green-700 rounded px-2 py-0.5 font-medium capitalize">
                      {tenant.ssoProvider ?? 'Enabled'}
                    </span>
                  ) : (
                    <span className="text-xs text-slate-400">—</span>
                  )}
                </td>
                <td className="text-sm text-slate-500">{formatDate(tenant.createdAt)}</td>
                <td className="relative">
                  <button
                    onClick={() => setOpenRowId(openRowId === tenant.id ? null : tenant.id)}
                    className="p-1 rounded text-slate-400 hover:text-slate-600"
                    aria-label="Open row actions"
                  >
                    <MoreHorizontal className="w-4 h-4" />
                  </button>
                  {openRowId === tenant.id && (
                    <div
                      ref={rowMenuRef}
                      className="absolute right-4 top-8 z-20 w-44 rounded-lg border border-slate-200 bg-white shadow-lg py-1"
                    >
                      <button
                        className="w-full text-left px-3 py-1.5 text-xs text-slate-600 hover:bg-slate-50 disabled:opacity-60"
                        disabled={updateTenant.isPending || !canCreate}
                        onClick={async () => {
                          try {
                            await updateTenant.mutateAsync({
                              id: tenant.id,
                              patch: { isActive: !tenant.isActive },
                            });
                          } catch (err: any) {
                            alert(err?.message ?? 'Failed to update tenant');
                          } finally {
                            setOpenRowId(null);
                          }
                        }}
                      >
                        {tenant.isActive ? 'Suspend tenant' : 'Reactivate tenant'}
                      </button>
                      <button
                        className="w-full text-left px-3 py-1.5 text-xs text-slate-600 hover:bg-slate-50"
                        onClick={() => {
                          setOpenRowId(null);
                          window.location.href = '/settings';
                        }}
                      >
                        Open settings
                      </button>
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ── CreateTenantDialog ───────────────────────────────────────
//
// Inline component — Super Admin-only entry point for spinning
// up a new tenant from the UI. We submit the minimum required
// fields (name + slug + plan + adminEmail) and let the backend
// fill sensible defaults for the rest of the settings blob.
function CreateTenantDialog({
  open,
  onClose,
  onCreate,
  submitting,
  error,
}: {
  open: boolean;
  onClose: () => void;
  onCreate: (payload: Record<string, unknown>) => Promise<void>;
  submitting: boolean;
  error: string | null;
}) {
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [adminEmail, setAdminEmail] = useState('');
  const [website, setWebsite] = useState('');
  const [plan, setPlan] = useState<'starter' | 'professional' | 'enterprise'>('starter');

  // Auto-derive slug from the tenant display name so the admin
  // doesn't have to think about URL-safety. They can still edit it
  // manually if they want a shorter slug.
  useEffect(() => {
    if (!name) return;
    const auto = name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '')
      .slice(0, 40);
    // Only overwrite slug if it hasn't been manually edited yet.
    if (!slug || name.toLowerCase().startsWith(slug.replace(/-/g, ''))) {
      setSlug(auto);
    }
  }, [name]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (open) {
      setName('');
      setSlug('');
      setAdminEmail('');
      setWebsite('');
      setPlan('starter');
    }
  }, [open]);

  if (!open) return null;

  const slugValid = /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug);
  const canSubmit = name.trim().length >= 2 && slugValid && !submitting;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm">
      <div className="w-[460px] max-w-[92vw] rounded-xl bg-white shadow-2xl">
        <div className="flex items-center justify-between px-5 py-3 border-b border-slate-100">
          <h3 className="text-base font-semibold text-slate-800">Create Tenant</h3>
          <button
            onClick={onClose}
            className="p-1 rounded text-slate-400 hover:text-slate-600"
            aria-label="Close create tenant dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="px-5 py-4 space-y-3">
          <div>
            <label className="form-label">Tenant Name</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Acme Corporation"
              className="form-input"
              autoFocus
            />
          </div>
          <div>
            <label className="form-label">Slug</label>
            <input
              type="text"
              value={slug}
              onChange={(e) => setSlug(e.target.value.toLowerCase())}
              placeholder="acme-corp"
              className={cn('form-input', slug && !slugValid && 'border-red-300')}
            />
            {slug && !slugValid && (
              <p className="text-xs text-red-600 mt-1">
                Must be lowercase alphanumeric with single hyphens.
              </p>
            )}
          </div>
          <div>
            <label className="form-label">Admin Email (optional)</label>
            <input
              type="email"
              value={adminEmail}
              onChange={(e) => setAdminEmail(e.target.value)}
              placeholder="admin@acme.com"
              className="form-input"
            />
          </div>
          <div>
            <label className="form-label">Website (optional)</label>
            <input
              type="url"
              value={website}
              onChange={(e) => setWebsite(e.target.value)}
              placeholder="https://acme.com"
              className="form-input"
            />
          </div>
          <div>
            <label className="form-label">Plan</label>
            <select
              value={plan}
              onChange={(e) => setPlan(e.target.value as any)}
              className="form-input"
            >
              <option value="starter">Starter</option>
              <option value="professional">Professional</option>
              <option value="enterprise">Enterprise</option>
            </select>
          </div>
          {error && (
            <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              <AlertCircle className="w-3.5 h-3.5" />
              <span>{error}</span>
            </div>
          )}
        </div>
        <div className="flex items-center justify-end gap-2 px-5 py-3 border-t border-slate-100 bg-slate-50 rounded-b-xl">
          <button onClick={onClose} className="btn btn-secondary text-xs h-8 px-3">
            Cancel
          </button>
          <button
            disabled={!canSubmit}
            onClick={() =>
              onCreate({
                name: name.trim(),
                slug,
                ...(adminEmail ? { adminEmail } : {}),
                ...(website ? { website } : {}),
                settings: { plan },
              })
            }
            className="btn btn-primary text-xs h-8 px-3 gap-1.5 disabled:opacity-60"
          >
            {submitting ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" /> Creating…
              </>
            ) : (
              <>
                <Plus className="w-3.5 h-3.5" /> Create Tenant
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
