'use client';

/**
 * Enterprise Role & Permission Management
 *
 * Tabs:
 *   1. Directory      — Role list with lifecycle management
 *   2. Permission Matrix — Role × Permission grid
 *   3. SoD Rules      — Separation of Duties configuration
 *   4. Hierarchy      — Inheritance tree visualization
 *   5. Violations     — Open SoD violation inbox
 */

import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Edit3,
  Filter,
  GitBranch,
  Loader2,
  Lock,
  MoreVertical,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Shield,
  ShieldAlert,
  ShieldCheck,
  ShieldX,
  Trash2,
  TrendingUp,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useUIStore } from '@/stores/ui-store';
import { toast } from '@/components/ui/use-toast';
import {
  useRolesDashboard,
  useRolesList,
  usePermissionsCatalogue,
  usePermissionMatrix,
  useRoleHierarchy,
  useSodRules,
  useSodViolations,
  useCreateRole,
  useUpdateRole,
  useDeleteRole,
  useCloneRole,
  usePublishRole,
  useArchiveRole,
  useRestoreRole,
  useCreateSodRule,
  useUpdateSodRule,
  useDeleteSodRule,
  useResolveSodViolation,
  useRunSodScan,
  type PermissionDef,
  type RoleSummary,
  type SodRule,
  type SodViolation,
  type RoleHierarchyNode,
  type CreateRolePayload,
} from '@/hooks/api/use-roles';
import { useLiveRoles } from '@/hooks/api/use-live-data';

// ── Types ─────────────────────────────────────────────────────────────────────

type Tab = 'directory' | 'matrix' | 'sod' | 'hierarchy' | 'violations';

type RoleFormState = {
  id: string | null;
  code: string;
  name: string;
  displayName: string;
  description: string;
  category: string;
  status: 'DRAFT' | 'ACTIVE';
  permissions: Set<string>;
  tags: string;
  parentId: string;
};

const EMPTY_FORM = (): RoleFormState => ({
  id: null,
  code: '',
  name: '',
  displayName: '',
  description: '',
  category: '',
  status: 'ACTIVE',
  permissions: new Set(),
  tags: '',
  parentId: '',
});

// ── Badge helpers ─────────────────────────────────────────────────────────────

function statusBadge(status: string) {
  const map: Record<string, string> = {
    ACTIVE: 'bg-emerald-50 text-emerald-700 border border-emerald-200',
    DRAFT: 'bg-amber-50 text-amber-700 border border-amber-200',
    PUBLISHED: 'bg-blue-50 text-blue-700 border border-blue-200',
    ARCHIVED: 'bg-slate-100 text-slate-500 border border-slate-200',
  };
  return map[status] ?? 'bg-slate-100 text-slate-500';
}

function severityBadge(severity: string) {
  const map: Record<string, string> = {
    CRITICAL: 'bg-red-100 text-red-700 border border-red-200',
    HIGH: 'bg-orange-100 text-orange-700 border border-orange-200',
    MEDIUM: 'bg-yellow-100 text-yellow-700 border border-yellow-200',
    LOW: 'bg-blue-100 text-blue-700 border border-blue-200',
  };
  return map[severity] ?? 'bg-slate-100 text-slate-500';
}

function roleTypeIcon(role: RoleSummary | RoleHierarchyNode) {
  if (role.isSystem) return <ShieldCheck className="w-3.5 h-3.5 text-purple-500" />;
  if (role.roleType === 'TEMPLATE') return <Copy className="w-3.5 h-3.5 text-blue-500" />;
  return <Shield className="w-3.5 h-3.5 text-indigo-400" />;
}

// ── Main Page ─────────────────────────────────────────────────────────────────

export default function RolesPage() {
  const { setBreadcrumbs } = useUIStore();
  const [activeTab, setActiveTab] = useState<Tab>('directory');

  useEffect(() => {
    setBreadcrumbs([
      { label: 'Admin', href: '/admin' },
      { label: 'Roles & Permissions', href: '/admin/roles' },
    ]);
  }, [setBreadcrumbs]);

  const tabs: Array<{ key: Tab; label: string; icon: React.ReactNode }> = [
    { key: 'directory', label: 'Role Directory', icon: <Shield className="w-3.5 h-3.5" /> },
    { key: 'matrix', label: 'Permission Matrix', icon: <Zap className="w-3.5 h-3.5" /> },
    { key: 'sod', label: 'SoD Rules', icon: <ShieldAlert className="w-3.5 h-3.5" /> },
    { key: 'hierarchy', label: 'Hierarchy', icon: <GitBranch className="w-3.5 h-3.5" /> },
    { key: 'violations', label: 'Violations', icon: <AlertTriangle className="w-3.5 h-3.5" /> },
  ];

  return (
    <div className="max-w-[1600px] space-y-5">
      {/* Header */}
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div>
          <h1 className="heading-1">Role & Permission Management</h1>
          <p className="text-sm text-slate-500 mt-1">
            Enterprise RBAC with SoD controls, permission inheritance, and access governance
          </p>
        </div>
      </div>

      {/* KPI Bar */}
      <RolesDashboardKPIs />

      {/* Tabs */}
      <div className="border-b border-slate-200">
        <nav className="flex gap-1 -mb-px">
          {tabs.map((tab) => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={cn(
                'inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap',
                activeTab === tab.key
                  ? 'border-indigo-600 text-indigo-600'
                  : 'border-transparent text-slate-500 hover:text-slate-700 hover:border-slate-300',
              )}
            >
              {tab.icon}
              {tab.label}
            </button>
          ))}
        </nav>
      </div>

      {/* Tab Content */}
      {activeTab === 'directory' && <RoleDirectory />}
      {activeTab === 'matrix' && <PermissionMatrixTab />}
      {activeTab === 'sod' && <SodRulesTab />}
      {activeTab === 'hierarchy' && <HierarchyTab />}
      {activeTab === 'violations' && <ViolationsTab />}
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// DASHBOARD KPI BAR
// ══════════════════════════════════════════════════════════════════════════════

function RolesDashboardKPIs() {
  const { data: stats, isLoading } = useRolesDashboard();

  const kpis = [
    { label: 'Total Roles', value: stats?.total ?? 0, sub: `${stats?.system ?? 0} system`, color: 'text-indigo-600', bg: 'bg-indigo-50' },
    { label: 'Custom Roles', value: stats?.custom ?? 0, sub: `${stats?.draft ?? 0} draft`, color: 'text-purple-600', bg: 'bg-purple-50' },
    { label: 'Assigned Seats', value: stats?.totalSeats ?? 0, sub: `${stats?.privilegedSeats ?? 0} privileged`, color: 'text-emerald-600', bg: 'bg-emerald-50' },
    { label: 'SoD Violations', value: stats?.sodViolations ?? 0, sub: 'open', color: stats?.sodViolations ? 'text-red-600' : 'text-slate-500', bg: stats?.sodViolations ? 'bg-red-50' : 'bg-slate-50' },
    { label: 'Pending Approvals', value: stats?.pendingApprovals ?? 0, sub: 'access requests', color: 'text-amber-600', bg: 'bg-amber-50' },
    { label: 'Recent Changes', value: stats?.recentChanges ?? 0, sub: 'last 7 days', color: 'text-blue-600', bg: 'bg-blue-50' },
  ];

  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3">
      {kpis.map(({ label, value, sub, color, bg }) => (
        <div key={label} className={cn('card p-4', bg)}>
          {isLoading ? (
            <div className="h-7 w-12 bg-slate-200 rounded animate-pulse mb-1" />
          ) : (
            <p className={cn('text-2xl font-bold', color)}>{value.toLocaleString()}</p>
          )}
          <p className="text-xs font-medium text-slate-700 mt-0.5">{label}</p>
          <p className="text-[10px] text-slate-400">{sub}</p>
        </div>
      ))}
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// TAB 1: ROLE DIRECTORY
// ══════════════════════════════════════════════════════════════════════════════

function RoleDirectory() {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState<RoleFormState>(EMPTY_FORM());
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [cloneSourceId, setCloneSourceId] = useState<string | null>(null);
  const [actionMenuId, setActionMenuId] = useState<string | null>(null);

  const { data: apiRoles, isLoading } = useRolesList({
    search: search || undefined,
    status: (statusFilter as 'DRAFT' | 'ACTIVE' | 'PUBLISHED' | 'ARCHIVED') || undefined,
    roleType: (typeFilter as 'SYSTEM' | 'CUSTOM' | 'TEMPLATE') || undefined,
    includeSystem: true,
  });
  const { data: catalogue } = usePermissionsCatalogue();
  const { data: apiLegacyRoles } = useLiveRoles();

  const createMut = useCreateRole();
  const updateMut = useUpdateRole();
  const deleteMut = useDeleteRole();
  const cloneMut = useCloneRole();
  const publishMut = usePublishRole();
  const archiveMut = useArchiveRole();
  const restoreMut = useRestoreRole();

  const roles = useMemo<RoleSummary[]>(() => {
    if (Array.isArray(apiRoles) && apiRoles.length > 0) return apiRoles;
    // Fallback to legacy roles with shape conversion
    if (Array.isArray(apiLegacyRoles) && apiLegacyRoles.length > 0) {
      return (apiLegacyRoles as unknown[]).map((r: unknown) => {
        const row = r as Record<string, unknown>;
        return {
          id: row.id as string,
          code: row.code as string,
          name: row.name as string,
          displayName: null,
          description: (row.description as string | null) ?? null,
          category: null,
          roleType: row.isSystem ? 'SYSTEM' : ('CUSTOM' as const),
          status: 'ACTIVE' as const,
          isSystem: row.isSystem as boolean,
          tenantId: (row.tenantId as string | null) ?? null,
          permissions: Array.isArray(row.permissions) ? row.permissions as string[] : [],
          effectivePermissions: Array.isArray(row.permissions) ? row.permissions as string[] : [],
          tags: [],
          version: 1,
          parentId: null,
          parentName: null,
          businessUnitId: null,
          departmentId: null,
          ownerId: null,
          userCount: (row.userCount as number) ?? 0,
          createdAt: (row.createdAt as string) ?? new Date().toISOString(),
          updatedAt: (row.createdAt as string) ?? new Date().toISOString(),
          publishedAt: null,
          archivedAt: null,
        };
      });
    }
    return [];
  }, [apiRoles, apiLegacyRoles]);

  const grouped = useMemo<Array<[string, PermissionDef[]]>>(() => {
    if (!catalogue) return [];
    const groups: Array<[string, PermissionDef[]]> = [];
    for (const p of catalogue) {
      const existing = groups.find(([g]) => g === p.group);
      if (existing) existing[1].push(p);
      else groups.push([p.group, [p]]);
    }
    return groups;
  }, [catalogue]);

  function openCreate() {
    setForm(EMPTY_FORM());
    setFormError(null);
    setFormOpen(true);
  }

  function openEdit(r: RoleSummary) {
    if (r.isSystem) return;
    setForm({
      id: r.id,
      code: r.code,
      name: r.name,
      displayName: r.displayName ?? '',
      description: r.description ?? '',
      category: r.category ?? '',
      status: (r.status === 'DRAFT' ? 'DRAFT' : 'ACTIVE') as 'DRAFT' | 'ACTIVE',
      permissions: new Set(r.permissions ?? []),
      tags: (r.tags ?? []).join(', '),
      parentId: r.parentId ?? '',
    });
    setFormError(null);
    setFormOpen(true);
  }

  async function submit() {
    setFormError(null);
    if (!form.name.trim()) { setFormError('Name is required'); return; }
    if (!form.id && !/^[A-Z][A-Z0-9_]*$/.test(form.code)) {
      setFormError('Code must be UPPER_SNAKE_CASE (e.g. INCIDENT_MANAGER)');
      return;
    }
    try {
      const payload: CreateRolePayload = {
        code: form.code,
        name: form.name.trim(),
        displayName: form.displayName.trim() || undefined,
        description: form.description.trim() || undefined,
        category: form.category.trim() || undefined,
        status: form.status,
        permissions: Array.from(form.permissions),
        tags: form.tags ? form.tags.split(',').map((t) => t.trim()).filter(Boolean) : [],
        parentId: form.parentId || undefined,
      };
      if (form.id) {
        await updateMut.mutateAsync({ id: form.id, patch: payload });
        toast({ title: 'Role updated successfully' });
      } else {
        await createMut.mutateAsync(payload);
        toast({ title: 'Role created successfully' });
      }
      setFormOpen(false);
    } catch (e) {
      const err = e as { response?: { data?: { message?: string | string[] } }; message?: string };
      const msg = err.response?.data?.message;
      setFormError(Array.isArray(msg) ? msg.join(', ') : msg ?? err.message ?? 'Save failed');
    }
  }

  async function handleClone(sourceId: string) {
    setCloneSourceId(sourceId);
    setForm({ ...EMPTY_FORM(), code: 'CLONED_ROLE', name: 'Cloned Role' });
    setFormOpen(true);
  }

  async function handleArchive(id: string) {
    try {
      await archiveMut.mutateAsync(id);
      toast({ title: 'Role archived' });
    } catch {
      toast({ title: 'Archive failed', variant: 'destructive' });
    }
  }

  async function handleRestore(id: string) {
    try {
      await restoreMut.mutateAsync(id);
      toast({ title: 'Role restored' });
    } catch {
      toast({ title: 'Restore failed', variant: 'destructive' });
    }
  }

  async function handlePublish(id: string) {
    try {
      await publishMut.mutateAsync(id);
      toast({ title: 'Role published' });
    } catch {
      toast({ title: 'Publish failed', variant: 'destructive' });
    }
  }

  async function confirmDelete() {
    if (!confirmDeleteId) return;
    try {
      await deleteMut.mutateAsync(confirmDeleteId);
      setConfirmDeleteId(null);
      toast({ title: 'Role deleted' });
    } catch (e) {
      const err = e as { response?: { data?: { message?: string } } };
      setFormError(err.response?.data?.message ?? 'Delete failed');
    }
  }

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px] max-w-xs">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
          <input
            type="text"
            placeholder="Search roles…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="form-input pl-9 h-9 text-sm"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="form-select h-9 text-sm"
        >
          <option value="">All Status</option>
          <option value="DRAFT">Draft</option>
          <option value="ACTIVE">Active</option>
          <option value="PUBLISHED">Published</option>
          <option value="ARCHIVED">Archived</option>
        </select>
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          className="form-select h-9 text-sm"
        >
          <option value="">All Types</option>
          <option value="SYSTEM">System</option>
          <option value="CUSTOM">Custom</option>
        </select>
        <div className="ml-auto">
          <button
            onClick={openCreate}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700 transition shadow-sm"
          >
            <Plus className="w-4 h-4" />
            Create Role
          </button>
        </div>
      </div>

      {/* Role Grid */}
      {isLoading && (
        <div className="text-center py-12 text-sm text-slate-400">
          <Loader2 className="w-5 h-5 animate-spin mx-auto mb-2" />
          Loading roles…
        </div>
      )}
      {!isLoading && roles.length === 0 && (
        <div className="text-center py-12 text-sm text-slate-400">No roles match the filters.</div>
      )}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {roles.map((role) => (
          <div
            key={role.id}
            className={cn('card p-5 flex flex-col gap-3 relative', role.status === 'ARCHIVED' && 'opacity-60')}
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 flex-wrap">
                  {roleTypeIcon(role)}
                  <span className="text-sm font-semibold text-slate-900 truncate">{role.name}</span>
                  {role.displayName && (
                    <span className="text-xs text-slate-400 truncate">({role.displayName})</span>
                  )}
                </div>
                <p className="text-[10px] font-mono text-slate-400 mt-0.5">{role.code}</p>
                <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                  <span className={cn('text-[10px] px-1.5 py-0.5 rounded font-medium', statusBadge(role.status))}>
                    {role.status}
                  </span>
                  {role.isSystem && (
                    <span className="text-[10px] text-slate-400 flex items-center gap-0.5">
                      <Lock className="w-2.5 h-2.5" /> System
                    </span>
                  )}
                  {role.category && (
                    <span className="text-[10px] bg-slate-100 text-slate-500 px-1.5 py-0.5 rounded">
                      {role.category}
                    </span>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-1 flex-shrink-0">
                <div className="text-right">
                  <div className="flex items-center gap-1 text-sm font-semibold text-slate-700">
                    <Users className="w-3.5 h-3.5 text-slate-400" />
                    {role.userCount}
                  </div>
                  <p className="text-[10px] text-slate-400">seats</p>
                </div>
                {/* Action menu */}
                <div className="relative">
                  <button
                    onClick={() => setActionMenuId(actionMenuId === role.id ? null : role.id)}
                    className="p-1 rounded hover:bg-slate-100 text-slate-400"
                  >
                    <MoreVertical className="w-4 h-4" />
                  </button>
                  {actionMenuId === role.id && (
                    <div className="absolute right-0 top-8 z-20 bg-white border border-slate-200 rounded-lg shadow-lg py-1 min-w-[160px]">
                      {!role.isSystem && (
                        <>
                          <button
                            onClick={() => { openEdit(role); setActionMenuId(null); }}
                            className="w-full flex items-center gap-2 px-3 py-1.5 text-xs text-slate-700 hover:bg-slate-50"
                          >
                            <Edit3 className="w-3 h-3" /> Edit
                          </button>
                          <button
                            onClick={() => { handleClone(role.id); setActionMenuId(null); }}
                            className="w-full flex items-center gap-2 px-3 py-1.5 text-xs text-slate-700 hover:bg-slate-50"
                          >
                            <Copy className="w-3 h-3" /> Clone
                          </button>
                          {role.status === 'DRAFT' && (
                            <button
                              onClick={() => { handlePublish(role.id); setActionMenuId(null); }}
                              className="w-full flex items-center gap-2 px-3 py-1.5 text-xs text-slate-700 hover:bg-slate-50"
                            >
                              <Check className="w-3 h-3" /> Publish
                            </button>
                          )}
                          {role.status !== 'ARCHIVED' && (
                            <button
                              onClick={() => { handleArchive(role.id); setActionMenuId(null); }}
                              className="w-full flex items-center gap-2 px-3 py-1.5 text-xs text-amber-700 hover:bg-amber-50"
                            >
                              <Archive className="w-3 h-3" /> Archive
                            </button>
                          )}
                          {role.status === 'ARCHIVED' && (
                            <button
                              onClick={() => { handleRestore(role.id); setActionMenuId(null); }}
                              className="w-full flex items-center gap-2 px-3 py-1.5 text-xs text-emerald-700 hover:bg-emerald-50"
                            >
                              <RotateCcw className="w-3 h-3" /> Restore
                            </button>
                          )}
                          <div className="border-t border-slate-100 my-1" />
                          <button
                            onClick={() => { setConfirmDeleteId(role.id); setActionMenuId(null); }}
                            className="w-full flex items-center gap-2 px-3 py-1.5 text-xs text-red-600 hover:bg-red-50"
                          >
                            <Trash2 className="w-3 h-3" /> Delete
                          </button>
                        </>
                      )}
                      {role.isSystem && (
                        <div className="px-3 py-1.5 text-xs text-slate-400 flex items-center gap-1">
                          <Lock className="w-3 h-3" /> Read-only
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Description */}
            {role.description && (
              <p className="text-xs text-slate-500 leading-relaxed line-clamp-2">{role.description}</p>
            )}

            {/* Inheritance */}
            {role.parentName && (
              <div className="flex items-center gap-1 text-[10px] text-slate-400">
                <GitBranch className="w-3 h-3" />
                Inherits from <span className="font-medium text-slate-600">{role.parentName}</span>
              </div>
            )}

            {/* Permission tags */}
            <div className="border-t border-slate-100 pt-2">
              <p className="text-[10px] uppercase tracking-wide text-slate-400 mb-1.5">
                Permissions ({(role.effectivePermissions ?? []).length} effective)
              </p>
              <div className="flex flex-wrap gap-1">
                {(role.effectivePermissions ?? []).slice(0, 5).map((perm) => (
                  <span key={perm} className="text-[10px] bg-slate-100 text-slate-600 rounded px-1.5 py-0.5 font-mono">
                    {perm}
                  </span>
                ))}
                {(role.effectivePermissions ?? []).length > 5 && (
                  <span className="text-[10px] text-slate-400">+{(role.effectivePermissions ?? []).length - 5} more</span>
                )}
                {(role.effectivePermissions ?? []).length === 0 && (
                  <span className="text-[10px] text-slate-400 italic">No permissions</span>
                )}
              </div>
            </div>

            {/* Tags */}
            {(role.tags ?? []).length > 0 && (
              <div className="flex gap-1 flex-wrap">
                {(role.tags ?? []).map((tag) => (
                  <span key={tag} className="text-[10px] bg-indigo-50 text-indigo-600 rounded px-1.5 py-0.5">
                    {tag}
                  </span>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Role Form Modal */}
      {formOpen && (
        <RoleFormModal
          form={form}
          setForm={setForm}
          formError={formError}
          setFormError={setFormError}
          grouped={grouped}
          onClose={() => { setFormOpen(false); setCloneSourceId(null); }}
          onSubmit={submit}
          isPending={createMut.isPending || updateMut.isPending}
          cloneSourceId={cloneSourceId}
        />
      )}

      {/* Delete Confirm */}
      {confirmDeleteId && (
        <DeleteConfirmModal
          onClose={() => { setConfirmDeleteId(null); setFormError(null); }}
          onConfirm={confirmDelete}
          isPending={deleteMut.isPending}
          error={formError}
        />
      )}
    </div>
  );
}

// ── Role Form Modal ───────────────────────────────────────────────────────────

function RoleFormModal({
  form, setForm, formError, setFormError, grouped, onClose, onSubmit, isPending, cloneSourceId,
}: {
  form: RoleFormState;
  setForm: React.Dispatch<React.SetStateAction<RoleFormState>>;
  formError: string | null;
  setFormError: (e: string | null) => void;
  grouped: Array<[string, PermissionDef[]]>;
  onClose: () => void;
  onSubmit: () => void;
  isPending: boolean;
  cloneSourceId: string | null;
}) {
  function togglePerm(key: string) {
    setForm((s) => {
      const next = new Set(s.permissions);
      if (next.has(key)) next.delete(key); else next.add(key);
      return { ...s, permissions: next };
    });
  }

  function toggleGroup(perms: Array<{ key: string }>) {
    setForm((s) => {
      const next = new Set(s.permissions);
      const allSelected = perms.every((p) => next.has(p.key));
      for (const p of perms) { if (allSelected) next.delete(p.key); else next.add(p.key); }
      return { ...s, permissions: next };
    });
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-start justify-center pt-8 px-4">
      <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-4xl max-h-[92vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 sticky top-0 bg-white z-10">
          <h2 className="text-lg font-semibold text-slate-900">
            {form.id ? 'Edit Role' : cloneSourceId ? 'Clone Role' : 'Create Custom Role'}
          </h2>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-6 py-5 space-y-5">
          {/* Basic Fields */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Code <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                value={form.code}
                onChange={(e) => setForm((s) => ({ ...s, code: e.target.value.toUpperCase() }))}
                disabled={Boolean(form.id)}
                className={cn('w-full px-3 py-2 text-sm border rounded-lg font-mono uppercase', 'border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-100 focus:border-indigo-400', form.id && 'bg-slate-50 text-slate-400 cursor-not-allowed')}
                placeholder="INCIDENT_MANAGER"
                maxLength={64}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Name <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                value={form.name}
                onChange={(e) => setForm((s) => ({ ...s, name: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-100 focus:border-indigo-400"
                placeholder="Incident Manager"
                maxLength={100}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Display Name</label>
              <input
                type="text"
                value={form.displayName}
                onChange={(e) => setForm((s) => ({ ...s, displayName: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-100 focus:border-indigo-400"
                placeholder="Incident Manager (Full Access)"
                maxLength={150}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Category</label>
              <input
                type="text"
                value={form.category}
                onChange={(e) => setForm((s) => ({ ...s, category: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-100 focus:border-indigo-400"
                placeholder="e.g. Security Operations"
                maxLength={100}
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Description</label>
            <textarea
              value={form.description}
              onChange={(e) => setForm((s) => ({ ...s, description: e.target.value }))}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-100 focus:border-indigo-400 min-h-[60px]"
              placeholder="Describe what this role is for…"
              maxLength={1000}
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Status</label>
              <select
                value={form.status}
                onChange={(e) => setForm((s) => ({ ...s, status: e.target.value as 'DRAFT' | 'ACTIVE' }))}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-100 focus:border-indigo-400"
              >
                <option value="ACTIVE">Active</option>
                <option value="DRAFT">Draft</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Tags (comma-separated)</label>
              <input
                type="text"
                value={form.tags}
                onChange={(e) => setForm((s) => ({ ...s, tags: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-100 focus:border-indigo-400"
                placeholder="security, operations, compliance"
              />
            </div>
          </div>

          {/* Permission Grid */}
          <div>
            <div className="flex items-center justify-between mb-3">
              <label className="block text-xs font-medium text-slate-700">
                Permissions <span className="text-slate-400 font-normal">({form.permissions.size} selected)</span>
              </label>
              <button
                type="button"
                onClick={() => setForm((s) => ({ ...s, permissions: new Set() }))}
                className="text-[11px] text-slate-400 hover:text-slate-600"
              >
                Clear all
              </button>
            </div>
            <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
              {grouped.map(([group, perms]) => {
                const allSelected = perms.every((p) => form.permissions.has(p.key));
                const someSelected = perms.some((p) => form.permissions.has(p.key));
                return (
                  <div key={group} className="border border-slate-200 rounded-lg overflow-hidden">
                    <button
                      type="button"
                      onClick={() => toggleGroup(perms)}
                      className="w-full flex items-center justify-between px-3 py-2 bg-slate-50 hover:bg-slate-100"
                    >
                      <span className="text-xs font-semibold text-slate-800">{group}</span>
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] text-slate-400">
                          {perms.filter((p) => form.permissions.has(p.key)).length}/{perms.length}
                        </span>
                        {allSelected ? (
                          <Check className="w-3 h-3 text-indigo-500" />
                        ) : someSelected ? (
                          <div className="w-3 h-3 border-2 border-indigo-400 rounded-sm flex items-center justify-center">
                            <div className="w-1.5 h-px bg-indigo-400" />
                          </div>
                        ) : (
                          <div className="w-3 h-3 border border-slate-300 rounded-sm" />
                        )}
                      </div>
                    </button>
                    <div className="divide-y divide-slate-100">
                      {perms.map((p) => (
                        <label key={p.key} className="flex items-start gap-2 px-3 py-2 hover:bg-slate-50 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={form.permissions.has(p.key)}
                            onChange={() => togglePerm(p.key)}
                            className="mt-0.5 rounded border-slate-300 text-indigo-600"
                          />
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2">
                              <p className="text-xs font-medium text-slate-800">{p.label}</p>
                              <code className="text-[10px] text-slate-400 font-mono">{p.key}</code>
                            </div>
                            <p className="text-[11px] text-slate-500 mt-0.5">{p.description}</p>
                          </div>
                        </label>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {formError && (
            <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-sm text-red-800">
              {formError}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-100 flex items-center justify-end gap-2 sticky bottom-0 bg-white">
          <button onClick={onClose} className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg">
            Cancel
          </button>
          <button
            onClick={onSubmit}
            disabled={isPending}
            className="px-4 py-2 text-sm font-medium bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 disabled:opacity-60 inline-flex items-center gap-2"
          >
            {isPending && <Loader2 className="w-4 h-4 animate-spin" />}
            {form.id ? 'Save changes' : 'Create role'}
          </button>
        </div>
      </div>
    </div>
  );
}

function DeleteConfirmModal({ onClose, onConfirm, isPending, error }: {
  onClose: () => void;
  onConfirm: () => void;
  isPending: boolean;
  error: string | null;
}) {
  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center px-4">
      <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-md p-6">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-full bg-red-50 border border-red-200 flex items-center justify-center flex-shrink-0">
            <Trash2 className="w-5 h-5 text-red-600" />
          </div>
          <div className="flex-1">
            <h3 className="text-base font-semibold text-slate-900">Delete role?</h3>
            <p className="text-sm text-slate-600 mt-1">
              Roles can only be deleted if no users are assigned. The API will reject the request otherwise.
            </p>
            {error && <div className="mt-2 text-xs text-red-700 bg-red-50 border border-red-100 rounded p-2">{error}</div>}
          </div>
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <button onClick={onClose} className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg">Cancel</button>
          <button
            onClick={onConfirm}
            disabled={isPending}
            className="px-4 py-2 text-sm font-medium bg-red-600 text-white rounded-lg hover:bg-red-700 disabled:opacity-60 inline-flex items-center gap-2"
          >
            {isPending && <Loader2 className="w-4 h-4 animate-spin" />}
            Delete
          </button>
        </div>
      </div>
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// TAB 2: PERMISSION MATRIX
// ══════════════════════════════════════════════════════════════════════════════

function PermissionMatrixTab() {
  const { data: matrix, isLoading } = usePermissionMatrix();
  const [groupFilter, setGroupFilter] = useState('');

  const groups = useMemo(() => {
    return matrix?.groups ?? [];
  }, [matrix]);

  const filteredPerms = useMemo(() => {
    if (!matrix) return [];
    if (!groupFilter) return matrix.permissions;
    return matrix.permissions.filter((p) => p.group === groupFilter);
  }, [matrix, groupFilter]);

  if (isLoading) return <div className="py-12 text-center text-sm text-slate-400"><Loader2 className="w-5 h-5 animate-spin mx-auto mb-2" />Loading matrix…</div>;
  if (!matrix) return <div className="py-12 text-center text-sm text-slate-400">Matrix unavailable</div>;

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <Filter className="w-4 h-4 text-slate-400" />
        <select
          value={groupFilter}
          onChange={(e) => setGroupFilter(e.target.value)}
          className="form-select h-9 text-sm"
        >
          <option value="">All Permission Groups</option>
          {groups.map((g) => <option key={g} value={g}>{g}</option>)}
        </select>
        <span className="text-xs text-slate-400">{filteredPerms.length} permissions</span>
      </div>

      <div className="overflow-x-auto border border-slate-200 rounded-xl">
        <table className="min-w-full text-xs">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-200">
              <th className="sticky left-0 bg-slate-50 px-4 py-3 text-left font-semibold text-slate-700 min-w-[200px] border-r border-slate-200">
                Permission
              </th>
              {matrix.roles.map((role) => (
                <th key={role.id} className="px-2 py-3 text-center font-medium text-slate-600 whitespace-nowrap min-w-[90px]">
                  <div className="flex flex-col items-center gap-0.5">
                    {role.isSystem ? <Lock className="w-3 h-3 text-slate-400" /> : <Shield className="w-3 h-3 text-indigo-400" />}
                    <span className="text-[10px] font-mono">{role.code.replace(/_/g, ' ')}</span>
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filteredPerms.map((perm, i) => (
              <tr key={perm.key} className={cn('border-b border-slate-100', i % 2 === 0 ? 'bg-white' : 'bg-slate-50/40')}>
                <td className="sticky left-0 bg-inherit px-4 py-2 border-r border-slate-200">
                  <div>
                    <span className="font-medium text-slate-700">{perm.label}</span>
                    <code className="ml-2 text-[10px] text-slate-400">{perm.key}</code>
                  </div>
                  <p className="text-[10px] text-slate-400 mt-0.5">{perm.group}</p>
                </td>
                {matrix.roles.map((role) => {
                  const granted = matrix.matrix[role.code]?.[perm.key] ?? false;
                  return (
                    <td key={role.id} className="px-2 py-2 text-center">
                      {granted ? (
                        <span className="inline-flex items-center justify-center w-5 h-5 bg-emerald-100 rounded-full">
                          <Check className="w-3 h-3 text-emerald-600" />
                        </span>
                      ) : (
                        <span className="inline-block w-5 h-5 rounded-full bg-slate-100" />
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// TAB 3: SOD RULES
// ══════════════════════════════════════════════════════════════════════════════

function SodRulesTab() {
  const { data: rules, isLoading } = useSodRules();
  const createMut = useCreateSodRule();
  const updateMut = useUpdateSodRule();
  const deleteMut = useDeleteSodRule();
  const scanMut = useRunSodScan();

  const [showCreate, setShowCreate] = useState(false);
  const [newRule, setNewRule] = useState({
    name: '',
    description: '',
    roleAId: '',
    roleBId: '',
    severity: 'HIGH',
    ruleType: 'ROLE_CONFLICT',
  });

  const { data: allRoles } = useRolesList({ includeSystem: true });

  async function createRule() {
    if (!newRule.name.trim()) return;
    try {
      await createMut.mutateAsync({
        name: newRule.name.trim(),
        description: newRule.description.trim() || undefined,
        roleAId: newRule.roleAId || undefined,
        roleBId: newRule.roleBId || undefined,
        ruleType: newRule.ruleType as 'ROLE_CONFLICT',
        severity: newRule.severity as 'HIGH',
      });
      setShowCreate(false);
      setNewRule({ name: '', description: '', roleAId: '', roleBId: '', severity: 'HIGH', ruleType: 'ROLE_CONFLICT' });
      toast({ title: 'SoD rule created' });
    } catch {
      toast({ title: 'Failed to create rule', variant: 'destructive' });
    }
  }

  async function toggleActive(rule: SodRule) {
    await updateMut.mutateAsync({ id: rule.id, patch: { isActive: !rule.isActive } });
  }

  async function deleteRule(id: string) {
    await deleteMut.mutateAsync(id);
    toast({ title: 'SoD rule deleted' });
  }

  async function runScan() {
    try {
      const result = await scanMut.mutateAsync();
      toast({ title: `Scan complete: ${result.violations} violations found across ${result.scanned} rules` });
    } catch {
      toast({ title: 'Scan failed', variant: 'destructive' });
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-sm font-semibold text-slate-800">Separation of Duties Rules</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Define conflicting role/permission combinations to detect and prevent SoD violations.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={runScan}
            disabled={scanMut.isPending}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-60"
          >
            {scanMut.isPending ? <Loader2 className="w-3 h-3 animate-spin" /> : <RefreshCw className="w-3 h-3" />}
            Run Scan
          </button>
          <button
            onClick={() => setShowCreate(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-indigo-600 text-white rounded-lg hover:bg-indigo-700"
          >
            <Plus className="w-3 h-3" /> Add Rule
          </button>
        </div>
      </div>

      {/* Create Rule Form */}
      {showCreate && (
        <div className="card p-5 border-2 border-indigo-100 space-y-3">
          <h4 className="text-sm font-semibold text-slate-800">New SoD Rule</h4>
          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2">
              <label className="block text-xs font-medium text-slate-600 mb-1">Rule Name *</label>
              <input
                type="text"
                value={newRule.name}
                onChange={(e) => setNewRule((r) => ({ ...r, name: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-100"
                placeholder="e.g. No Create + Approve on same record"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Role A (Conflict)</label>
              <select
                value={newRule.roleAId}
                onChange={(e) => setNewRule((r) => ({ ...r, roleAId: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-100"
              >
                <option value="">Select role…</option>
                {allRoles?.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Role B (Conflict)</label>
              <select
                value={newRule.roleBId}
                onChange={(e) => setNewRule((r) => ({ ...r, roleBId: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-100"
              >
                <option value="">Select role…</option>
                {allRoles?.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Severity</label>
              <select
                value={newRule.severity}
                onChange={(e) => setNewRule((r) => ({ ...r, severity: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-100"
              >
                <option value="LOW">Low</option>
                <option value="MEDIUM">Medium</option>
                <option value="HIGH">High</option>
                <option value="CRITICAL">Critical</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Description</label>
              <input
                type="text"
                value={newRule.description}
                onChange={(e) => setNewRule((r) => ({ ...r, description: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-100"
                placeholder="Optional description…"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button onClick={() => setShowCreate(false)} className="px-3 py-1.5 text-xs text-slate-700 hover:bg-slate-100 rounded-lg">Cancel</button>
            <button
              onClick={createRule}
              disabled={createMut.isPending}
              className="px-3 py-1.5 text-xs bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 disabled:opacity-60 inline-flex items-center gap-1"
            >
              {createMut.isPending && <Loader2 className="w-3 h-3 animate-spin" />}
              Create Rule
            </button>
          </div>
        </div>
      )}

      {/* Rules List */}
      {isLoading && <div className="text-center py-8 text-sm text-slate-400"><Loader2 className="w-4 h-4 animate-spin mx-auto mb-1" />Loading…</div>}
      {!isLoading && (!rules || rules.length === 0) && (
        <div className="text-center py-12 text-sm text-slate-400">
          <ShieldAlert className="w-8 h-8 mx-auto mb-2 opacity-40" />
          No SoD rules defined. Add rules to detect conflicting access.
        </div>
      )}
      <div className="space-y-2">
        {rules?.map((rule) => (
          <div key={rule.id} className={cn('card p-4 flex items-start gap-4', !rule.isActive && 'opacity-60')}>
            <div className={cn('w-2 h-2 rounded-full mt-2 flex-shrink-0', {
              'bg-red-500': rule.severity === 'CRITICAL',
              'bg-orange-500': rule.severity === 'HIGH',
              'bg-yellow-500': rule.severity === 'MEDIUM',
              'bg-blue-400': rule.severity === 'LOW',
            })} />
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <p className="text-sm font-semibold text-slate-800">{rule.name}</p>
                <span className={cn('text-[10px] px-1.5 py-0.5 rounded font-medium', severityBadge(rule.severity))}>
                  {rule.severity}
                </span>
                {!rule.isActive && (
                  <span className="text-[10px] text-slate-400 bg-slate-100 px-1.5 py-0.5 rounded">Disabled</span>
                )}
              </div>
              {rule.description && <p className="text-xs text-slate-500 mt-0.5">{rule.description}</p>}
              <div className="flex items-center gap-4 mt-1.5 flex-wrap">
                {rule.roleAName && rule.roleBName && (
                  <span className="text-xs text-slate-600">
                    <span className="font-medium">{rule.roleAName}</span>
                    <span className="text-slate-400 mx-1">↔</span>
                    <span className="font-medium">{rule.roleBName}</span>
                  </span>
                )}
                {rule.violationCount > 0 && (
                  <span className="text-xs text-red-600 font-medium flex items-center gap-1">
                    <AlertTriangle className="w-3 h-3" />
                    {rule.violationCount} violation{rule.violationCount !== 1 ? 's' : ''}
                  </span>
                )}
              </div>
            </div>
            <div className="flex items-center gap-1 flex-shrink-0">
              <button
                onClick={() => toggleActive(rule)}
                className={cn('text-xs px-2 py-1 rounded border transition-colors', rule.isActive ? 'border-slate-200 text-slate-600 hover:bg-slate-50' : 'border-emerald-200 text-emerald-600 hover:bg-emerald-50')}
              >
                {rule.isActive ? 'Disable' : 'Enable'}
              </button>
              <button
                onClick={() => deleteRule(rule.id)}
                className="p-1 text-slate-400 hover:text-red-500 hover:bg-red-50 rounded"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// TAB 4: HIERARCHY
// ══════════════════════════════════════════════════════════════════════════════

type TreeNode = RoleHierarchyNode & { children: TreeNode[] };

function HierarchyTab() {
  const { data: nodes, isLoading } = useRoleHierarchy();
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  const tree = useMemo<TreeNode[]>(() => {
    if (!nodes) return [];
    const byId = new Map<string, TreeNode>(nodes.map((n) => [n.id, { ...n, children: [] }]));
    const roots: TreeNode[] = [];
    for (const node of byId.values()) {
      if (!node.parentId) {
        roots.push(node);
      } else {
        const parent = byId.get(node.parentId);
        if (parent) parent.children.push(node);
        else roots.push(node);
      }
    }
    return roots;
  }, [nodes]);

  function toggle(id: string) {
    setExpanded((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  }

  function RenderNode({ node, depth }: { node: TreeNode; depth: number }) {
    const hasChildren = node.children.length > 0;
    const isExpanded = expanded.has(node.id);
    return (
      <div>
        <div
          className={cn('flex items-center gap-2 py-2 px-3 rounded-lg hover:bg-slate-50 cursor-default')}
          style={{ paddingLeft: depth * 24 + 12 }}
        >
          {hasChildren ? (
            <button onClick={() => toggle(node.id)} className="text-slate-400 hover:text-slate-600">
              {isExpanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
            </button>
          ) : (
            <div className="w-3.5" />
          )}
          {roleTypeIcon(node)}
          <span className="text-sm text-slate-800 font-medium">{node.name}</span>
          <span className="text-[10px] font-mono text-slate-400">{node.code}</span>
          <span className={cn('text-[10px] px-1.5 py-0.5 rounded font-medium ml-1', statusBadge(node.status))}>
            {node.status}
          </span>
          <span className="ml-auto text-xs text-slate-400 flex items-center gap-1">
            <Users className="w-3 h-3" /> {node.userCount ?? 0}
          </span>
        </div>
        {hasChildren && isExpanded && (
          <div>
            {node.children.map((child) => (
              <RenderNode key={child.id} node={child} depth={depth + 1} />
            ))}
          </div>
        )}
      </div>
    );
  }

  if (isLoading) return <div className="py-12 text-center text-sm text-slate-400"><Loader2 className="w-5 h-5 animate-spin mx-auto mb-2" />Loading hierarchy…</div>;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-sm font-semibold text-slate-800">Role Inheritance Hierarchy</h3>
          <p className="text-xs text-slate-500 mt-0.5">Child roles inherit all permissions from parent roles.</p>
        </div>
        <div className="flex gap-2">
          <button onClick={() => setExpanded(new Set(nodes?.map((n) => n.id) ?? []))} className="text-xs text-slate-500 hover:text-slate-700">Expand all</button>
          <button onClick={() => setExpanded(new Set())} className="text-xs text-slate-500 hover:text-slate-700">Collapse all</button>
        </div>
      </div>
      <div className="card p-3">
        {tree.length === 0 ? (
          <div className="text-center py-8 text-sm text-slate-400">No roles found.</div>
        ) : (
          tree.map((node) => <RenderNode key={node.id} node={node} depth={0} />)
        )}
      </div>
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// TAB 5: VIOLATIONS
// ══════════════════════════════════════════════════════════════════════════════

function ViolationsTab() {
  const { data: violations, isLoading } = useSodViolations();
  const resolveMut = useResolveSodViolation();
  const [resolveId, setResolveId] = useState<string | null>(null);
  const [resolveStatus, setResolveStatus] = useState<'ACKNOWLEDGED' | 'REMEDIATED' | 'WAIVED'>('ACKNOWLEDGED');
  const [resolveNotes, setResolveNotes] = useState('');

  const open = violations?.filter((v) => v.status === 'OPEN') ?? [];
  const resolved = violations?.filter((v) => v.status !== 'OPEN') ?? [];

  async function resolve() {
    if (!resolveId) return;
    await resolveMut.mutateAsync({ id: resolveId, status: resolveStatus, notes: resolveNotes || undefined });
    setResolveId(null);
    toast({ title: `Violation ${resolveStatus.toLowerCase()}` });
  }

  function ViolationCard({ v }: { v: SodViolation }) {
    return (
      <div className={cn('card p-4 flex items-start gap-3', v.status !== 'OPEN' && 'opacity-60')}>
        <ShieldX className={cn('w-5 h-5 flex-shrink-0 mt-0.5', {
          'text-red-500': v.rule?.severity === 'CRITICAL',
          'text-orange-500': v.rule?.severity === 'HIGH',
          'text-yellow-500': v.rule?.severity === 'MEDIUM',
          'text-blue-400': v.rule?.severity === 'LOW',
        })} />
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <p className="text-sm font-semibold text-slate-800">{v.rule?.name ?? 'Unknown rule'}</p>
            {v.rule?.severity && (
              <span className={cn('text-[10px] px-1.5 py-0.5 rounded', severityBadge(v.rule.severity))}>
                {v.rule.severity}
              </span>
            )}
            <span className={cn('text-[10px] px-1.5 py-0.5 rounded border', {
              'bg-red-50 text-red-700 border-red-200': v.status === 'OPEN',
              'bg-yellow-50 text-yellow-700 border-yellow-200': v.status === 'ACKNOWLEDGED',
              'bg-emerald-50 text-emerald-700 border-emerald-200': v.status === 'REMEDIATED',
              'bg-slate-50 text-slate-500 border-slate-200': v.status === 'WAIVED',
            })}>
              {v.status}
            </span>
          </div>
          {v.user && (
            <p className="text-xs text-slate-600 mt-0.5">
              User: <span className="font-medium">{v.user.firstName} {v.user.lastName}</span>
              <span className="text-slate-400 ml-1">({v.user.email})</span>
            </p>
          )}
          <p className="text-[10px] text-slate-400 mt-0.5">
            Detected {new Date(v.detectedAt).toLocaleDateString()}
          </p>
          {v.notes && <p className="text-xs text-slate-500 mt-1 italic">{v.notes}</p>}
        </div>
        {v.status === 'OPEN' && (
          <button
            onClick={() => { setResolveId(v.id); setResolveNotes(''); }}
            className="text-xs px-2 py-1 border border-slate-200 rounded-lg hover:bg-slate-50 text-slate-600 flex-shrink-0"
          >
            Resolve
          </button>
        )}
      </div>
    );
  }

  if (isLoading) return <div className="py-12 text-center text-sm text-slate-400"><Loader2 className="w-5 h-5 animate-spin mx-auto mb-2" />Loading…</div>;

  return (
    <div className="space-y-5">
      {/* Open violations */}
      <div>
        <div className="flex items-center gap-2 mb-3">
          <AlertTriangle className="w-4 h-4 text-red-500" />
          <h3 className="text-sm font-semibold text-slate-800">Open Violations ({open.length})</h3>
        </div>
        {open.length === 0 ? (
          <div className="card p-8 text-center">
            <TrendingUp className="w-8 h-8 text-emerald-500 mx-auto mb-2" />
            <p className="text-sm font-medium text-slate-700">No open SoD violations</p>
            <p className="text-xs text-slate-400 mt-1">Run a scan after adding SoD rules to detect conflicts.</p>
          </div>
        ) : (
          <div className="space-y-2">{open.map((v) => <ViolationCard key={v.id} v={v} />)}</div>
        )}
      </div>

      {/* Resolved */}
      {resolved.length > 0 && (
        <div>
          <h3 className="text-sm font-semibold text-slate-600 mb-3">Resolved ({resolved.length})</h3>
          <div className="space-y-2">{resolved.map((v) => <ViolationCard key={v.id} v={v} />)}</div>
        </div>
      )}

      {/* Resolve Dialog */}
      {resolveId && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center px-4">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-md p-6 space-y-4">
            <h3 className="text-base font-semibold text-slate-900">Resolve Violation</h3>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Resolution</label>
              <select
                value={resolveStatus}
                onChange={(e) => setResolveStatus(e.target.value as typeof resolveStatus)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              >
                <option value="ACKNOWLEDGED">Acknowledged</option>
                <option value="REMEDIATED">Remediated</option>
                <option value="WAIVED">Waived</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Notes</label>
              <textarea
                value={resolveNotes}
                onChange={(e) => setResolveNotes(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg min-h-[80px]"
                placeholder="Explain your resolution…"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button onClick={() => setResolveId(null)} className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg">Cancel</button>
              <button
                onClick={resolve}
                disabled={resolveMut.isPending}
                className="px-4 py-2 text-sm font-medium bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 disabled:opacity-60 inline-flex items-center gap-2"
              >
                {resolveMut.isPending && <Loader2 className="w-4 h-4 animate-spin" />}
                Resolve
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
