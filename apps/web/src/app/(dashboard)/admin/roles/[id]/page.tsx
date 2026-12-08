'use client';

import { useEffect, useMemo, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import {
  ArrowLeft,
  Archive,
  Check,
  ChevronRight,
  Clock,
  Copy,
  Edit3,
  GitBranch,
  GitCommit,
  History,
  Loader2,
  Lock,
  MoreHorizontal,
  RotateCcw,
  Save,
  Shield,
  ShieldCheck,
  Trash2,
  TrendingUp,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { cn, formatDate, formatRelativeTime, initials, getAvatarColor } from '@/lib/utils';
import { useUIStore } from '@/stores/ui-store';
import { toast } from '@/components/ui/use-toast';
import {
  useRole,
  useRoleUsers,
  useRoleHistory,
  usePermissionsCatalogue,
  useUpdateRole,
  usePublishRole,
  useArchiveRole,
  useRestoreRole,
  useCloneRole,
  useDeleteRole,
  useAssignRoleToUser,
  type RoleSummary,
  type RoleChangeLogEntry,
  type PermissionDef,
} from '@/hooks/api/use-roles';

// ── Types ─────────────────────────────────────────────────────────────────────

type DetailTab = 'overview' | 'permissions' | 'users' | 'history';

// ── Helpers ───────────────────────────────────────────────────────────────────

function statusBadge(status: string) {
  const map: Record<string, string> = {
    ACTIVE: 'bg-emerald-50 text-emerald-700 border border-emerald-200',
    DRAFT: 'bg-amber-50 text-amber-700 border border-amber-200',
    PUBLISHED: 'bg-blue-50 text-blue-700 border border-blue-200',
    ARCHIVED: 'bg-slate-100 text-slate-500 border border-slate-200',
  };
  return map[status] ?? 'bg-slate-100 text-slate-500';
}

function actionBadge(action: string) {
  const map: Record<string, string> = {
    CREATED: 'bg-emerald-50 text-emerald-700',
    UPDATED: 'bg-blue-50 text-blue-700',
    PUBLISHED: 'bg-indigo-50 text-indigo-700',
    ARCHIVED: 'bg-slate-100 text-slate-600',
    RESTORED: 'bg-amber-50 text-amber-700',
    PERMISSION_CHANGED: 'bg-purple-50 text-purple-700',
    USER_ASSIGNED: 'bg-teal-50 text-teal-700',
    USER_UNASSIGNED: 'bg-orange-50 text-orange-700',
    DELETED: 'bg-red-50 text-red-700',
  };
  return map[action] ?? 'bg-slate-50 text-slate-600';
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default function RoleDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { setBreadcrumbs } = useUIStore();
  const [activeTab, setActiveTab] = useState<DetailTab>('overview');

  const { data: role, isLoading } = useRole(id);
  const updateMut = useUpdateRole();
  const publishMut = usePublishRole();
  const archiveMut = useArchiveRole();
  const restoreMut = useRestoreRole();
  const cloneMut = useCloneRole();
  const deleteMut = useDeleteRole();

  useEffect(() => {
    setBreadcrumbs([
      { label: 'Admin', href: '/admin' },
      { label: 'Roles & Permissions', href: '/admin/roles' },
      { label: role?.name ?? 'Role Detail', href: `/admin/roles/${id}` },
    ]);
  }, [setBreadcrumbs, id, role?.name]);

  const tabs: Array<{ key: DetailTab; label: string; icon: React.ReactNode }> = [
    { key: 'overview', label: 'Overview', icon: <Shield className="w-3.5 h-3.5" /> },
    { key: 'permissions', label: 'Permissions', icon: <Zap className="w-3.5 h-3.5" /> },
    { key: 'users', label: 'Assigned Users', icon: <Users className="w-3.5 h-3.5" /> },
    { key: 'history', label: 'Change History', icon: <History className="w-3.5 h-3.5" /> },
  ];

  async function handlePublish() {
    try {
      await publishMut.mutateAsync(id);
      toast({ title: 'Role published' });
    } catch {
      toast({ title: 'Publish failed', variant: 'destructive' });
    }
  }

  async function handleArchive() {
    try {
      await archiveMut.mutateAsync(id);
      toast({ title: 'Role archived' });
    } catch {
      toast({ title: 'Archive failed', variant: 'destructive' });
    }
  }

  async function handleRestore() {
    try {
      await restoreMut.mutateAsync(id);
      toast({ title: 'Role restored' });
    } catch {
      toast({ title: 'Restore failed', variant: 'destructive' });
    }
  }

  async function handleClone() {
    try {
      const cloned = await cloneMut.mutateAsync({ id, overrides: { name: `${role?.name ?? 'Role'} (Copy)` } });
      toast({ title: `Cloned as "${(cloned as { name?: string }).name ?? 'new role'}"` });
    } catch {
      toast({ title: 'Clone failed', variant: 'destructive' });
    }
  }

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-24">
        <Loader2 className="w-6 h-6 animate-spin text-indigo-500" />
      </div>
    );
  }

  if (!role) {
    return (
      <div className="flex flex-col items-center justify-center py-24 gap-3">
        <Shield className="w-12 h-12 text-slate-200" />
        <p className="text-sm text-slate-500">Role not found</p>
        <Link href="/admin/roles" className="text-sm text-indigo-600 hover:underline flex items-center gap-1">
          <ArrowLeft className="w-4 h-4" /> Back to roles
        </Link>
      </div>
    );
  }

  return (
    <div className="max-w-[1400px] space-y-5">
      {/* Back link */}
      <Link href="/admin/roles" className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-700">
        <ArrowLeft className="w-4 h-4" />
        Roles & Permissions
      </Link>

      {/* Role Header */}
      <RoleHeader
        role={role}
        onPublish={handlePublish}
        onArchive={handleArchive}
        onRestore={handleRestore}
        onClone={handleClone}
        isPublishing={publishMut.isPending}
        isArchiving={archiveMut.isPending}
        isRestoring={restoreMut.isPending}
        isCloning={cloneMut.isPending}
      />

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
      {activeTab === 'overview' && <OverviewTab role={role} updateMut={updateMut} />}
      {activeTab === 'permissions' && <PermissionsTab role={role} updateMut={updateMut} />}
      {activeTab === 'users' && <UsersTab roleId={id} />}
      {activeTab === 'history' && <HistoryTab roleId={id} />}
    </div>
  );
}

// ── Role Header Card ──────────────────────────────────────────────────────────

function RoleHeader({
  role,
  onPublish,
  onArchive,
  onRestore,
  onClone,
  isPublishing,
  isArchiving,
  isRestoring,
  isCloning,
}: {
  role: RoleSummary;
  onPublish: () => void;
  onArchive: () => void;
  onRestore: () => void;
  onClone: () => void;
  isPublishing: boolean;
  isArchiving: boolean;
  isRestoring: boolean;
  isCloning: boolean;
}) {
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <div className="card p-6 flex flex-wrap items-start justify-between gap-4">
      {/* Left: icon + name + meta */}
      <div className="flex items-start gap-4">
        <div className={cn(
          'w-12 h-12 rounded-xl flex items-center justify-center flex-shrink-0',
          role.isSystem ? 'bg-purple-100' : 'bg-indigo-100',
        )}>
          {role.isSystem
            ? <ShieldCheck className="w-6 h-6 text-purple-600" />
            : <Shield className="w-6 h-6 text-indigo-600" />}
        </div>
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-xl font-bold text-slate-900">{role.name}</h1>
            {role.displayName && (
              <span className="text-sm text-slate-400">({role.displayName})</span>
            )}
            <span className={cn('text-xs px-2 py-0.5 rounded-full font-medium', statusBadge(role.status))}>
              {role.status}
            </span>
            {role.isSystem && (
              <span className="text-xs text-slate-400 flex items-center gap-0.5">
                <Lock className="w-3 h-3" /> System role
              </span>
            )}
          </div>
          <p className="text-sm font-mono text-slate-400 mt-0.5">{role.code}</p>
          {role.description && <p className="text-sm text-slate-600 mt-1 max-w-xl">{role.description}</p>}
          <div className="flex items-center gap-4 mt-2 text-xs text-slate-500 flex-wrap">
            {role.category && (
              <span className="bg-slate-100 px-2 py-0.5 rounded">{role.category}</span>
            )}
            {role.parentName && (
              <span className="flex items-center gap-1">
                <GitBranch className="w-3 h-3" /> Inherits from{' '}
                <span className="font-medium text-slate-700">{role.parentName}</span>
              </span>
            )}
            <span className="flex items-center gap-1">
              <Users className="w-3 h-3" /> {role.userCount} user{role.userCount !== 1 ? 's' : ''} assigned
            </span>
            <span>v{role.version}</span>
          </div>
          {(role.tags ?? []).length > 0 && (
            <div className="flex gap-1 mt-2 flex-wrap">
              {(role.tags ?? []).map((tag) => (
                <span key={tag} className="text-[11px] bg-indigo-50 text-indigo-600 rounded px-2 py-0.5">{tag}</span>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Right: actions */}
      {!role.isSystem && (
        <div className="flex items-center gap-2">
          {role.status === 'DRAFT' && (
            <button
              onClick={onPublish}
              disabled={isPublishing}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 disabled:opacity-60"
            >
              {isPublishing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
              Publish
            </button>
          )}
          <div className="relative">
            <button
              onClick={() => setMenuOpen((s) => !s)}
              className="p-2 border border-slate-200 rounded-lg hover:bg-slate-50"
            >
              <MoreHorizontal className="w-4 h-4 text-slate-500" />
            </button>
            {menuOpen && (
              <div className="absolute right-0 top-10 z-20 bg-white border border-slate-200 rounded-xl shadow-lg py-1 min-w-[160px]">
                <button
                  onClick={() => { onClone(); setMenuOpen(false); }}
                  disabled={isCloning}
                  className="w-full flex items-center gap-2 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50"
                >
                  <Copy className="w-4 h-4" />
                  {isCloning ? 'Cloning…' : 'Clone role'}
                </button>
                {role.status !== 'ARCHIVED' && (
                  <button
                    onClick={() => { onArchive(); setMenuOpen(false); }}
                    disabled={isArchiving}
                    className="w-full flex items-center gap-2 px-3 py-2 text-sm text-amber-700 hover:bg-amber-50"
                  >
                    <Archive className="w-4 h-4" />
                    {isArchiving ? 'Archiving…' : 'Archive'}
                  </button>
                )}
                {role.status === 'ARCHIVED' && (
                  <button
                    onClick={() => { onRestore(); setMenuOpen(false); }}
                    disabled={isRestoring}
                    className="w-full flex items-center gap-2 px-3 py-2 text-sm text-emerald-700 hover:bg-emerald-50"
                  >
                    <RotateCcw className="w-4 h-4" />
                    {isRestoring ? 'Restoring…' : 'Restore'}
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ── Tab: Overview ─────────────────────────────────────────────────────────────

function OverviewTab({ role, updateMut }: {
  role: RoleSummary;
  updateMut: ReturnType<typeof useUpdateRole>;
}) {
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({ name: role.name, displayName: role.displayName ?? '', description: role.description ?? '', category: role.category ?? '' });
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setError(null);
    if (!form.name.trim()) { setError('Name is required'); return; }
    try {
      await updateMut.mutateAsync({ id: role.id, patch: {
        name: form.name.trim(),
        displayName: form.displayName.trim() || undefined,
        description: form.description.trim() || undefined,
        category: form.category.trim() || undefined,
      }});
      setEditing(false);
      toast({ title: 'Role updated' });
    } catch (e) {
      const err = e as { response?: { data?: { message?: string } } };
      setError(err.response?.data?.message ?? 'Save failed');
    }
  }

  const kpis = [
    { label: 'Direct Permissions', value: (role.permissions ?? []).length },
    { label: 'Effective Permissions', value: (role.effectivePermissions ?? []).length },
    { label: 'Assigned Users', value: role.userCount },
    { label: 'Version', value: `v${role.version}` },
  ];

  return (
    <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
      {/* Main info */}
      <div className="xl:col-span-2 space-y-4">
        {/* KPIs */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {kpis.map(({ label, value }) => (
            <div key={label} className="card p-4 text-center">
              <p className="text-2xl font-bold text-slate-900">{value}</p>
              <p className="text-xs text-slate-500 mt-0.5">{label}</p>
            </div>
          ))}
        </div>

        {/* Edit card */}
        <div className="card p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-800">Basic Information</h3>
            {!role.isSystem && !editing && (
              <button
                onClick={() => setEditing(true)}
                className="inline-flex items-center gap-1 text-xs text-indigo-600 hover:text-indigo-800"
              >
                <Edit3 className="w-3 h-3" /> Edit
              </button>
            )}
          </div>

          {editing ? (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Name *</label>
                  <input
                    type="text"
                    value={form.name}
                    onChange={(e) => setForm((s) => ({ ...s, name: e.target.value }))}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-100"
                    maxLength={100}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Display Name</label>
                  <input
                    type="text"
                    value={form.displayName}
                    onChange={(e) => setForm((s) => ({ ...s, displayName: e.target.value }))}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-100"
                    maxLength={150}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Category</label>
                  <input
                    type="text"
                    value={form.category}
                    onChange={(e) => setForm((s) => ({ ...s, category: e.target.value }))}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-100"
                    maxLength={100}
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Description</label>
                <textarea
                  value={form.description}
                  onChange={(e) => setForm((s) => ({ ...s, description: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-100 min-h-[80px]"
                  maxLength={1000}
                />
              </div>
              {error && (
                <div className="text-sm text-red-700 bg-red-50 border border-red-100 rounded-lg px-3 py-2">{error}</div>
              )}
              <div className="flex justify-end gap-2">
                <button onClick={() => setEditing(false)} className="px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-100 rounded-lg">Cancel</button>
                <button
                  onClick={save}
                  disabled={updateMut.isPending}
                  className="px-3 py-1.5 text-sm bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 disabled:opacity-60 inline-flex items-center gap-1"
                >
                  {updateMut.isPending ? <Loader2 className="w-3 h-3 animate-spin" /> : <Save className="w-3 h-3" />}
                  Save
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-3 text-sm">
              <DetailRow label="Code" value={<code className="text-xs font-mono bg-slate-100 px-2 py-0.5 rounded">{role.code}</code>} />
              <DetailRow label="Name" value={role.name} />
              {role.displayName && <DetailRow label="Display Name" value={role.displayName} />}
              {role.category && <DetailRow label="Category" value={role.category} />}
              {role.description && <DetailRow label="Description" value={role.description} />}
              <DetailRow label="Type" value={role.roleType} />
              <DetailRow label="System Role" value={role.isSystem ? 'Yes' : 'No'} />
              {role.parentName && (
                <DetailRow label="Parent Role" value={
                  <span className="flex items-center gap-1">
                    <GitBranch className="w-3 h-3 text-slate-400" />
                    {role.parentName}
                  </span>
                } />
              )}
            </div>
          )}
        </div>

        {/* Timestamps */}
        <div className="card p-5">
          <h3 className="text-sm font-semibold text-slate-800 mb-4">Lifecycle Timestamps</h3>
          <div className="space-y-2.5 text-sm">
            <DetailRow label="Created" value={formatDate(role.createdAt)} />
            <DetailRow label="Updated" value={formatRelativeTime(role.updatedAt)} />
            {role.publishedAt && <DetailRow label="Published" value={formatDate(role.publishedAt)} />}
            {role.archivedAt && <DetailRow label="Archived" value={formatDate(role.archivedAt)} />}
          </div>
        </div>
      </div>

      {/* Sidebar */}
      <div className="space-y-4">
        {/* Effective permissions summary */}
        <div className="card p-5">
          <h3 className="text-sm font-semibold text-slate-800 mb-3">Effective Permissions</h3>
          {(role.effectivePermissions ?? []).length === 0 ? (
            <p className="text-xs text-slate-400 italic">No permissions granted</p>
          ) : (
            <div className="flex flex-col gap-1 max-h-72 overflow-y-auto pr-1">
              {(role.effectivePermissions ?? []).map((perm) => (
                <span key={perm} className="text-[11px] font-mono bg-slate-100 text-slate-700 rounded px-2 py-1 truncate">
                  {perm}
                </span>
              ))}
            </div>
          )}
          {role.parentName && (role.effectivePermissions ?? []).length > (role.permissions ?? []).length && (
            <p className="text-[10px] text-slate-400 mt-2 flex items-center gap-1">
              <GitBranch className="w-3 h-3" />
              Includes {(role.effectivePermissions ?? []).length - (role.permissions ?? []).length} inherited from {role.parentName}
            </p>
          )}
        </div>

        {/* Tags */}
        {(role.tags ?? []).length > 0 && (
          <div className="card p-5">
            <h3 className="text-sm font-semibold text-slate-800 mb-3">Tags</h3>
            <div className="flex flex-wrap gap-1.5">
              {(role.tags ?? []).map((tag) => (
                <span key={tag} className="text-xs bg-indigo-50 text-indigo-600 rounded-full px-2.5 py-1">{tag}</span>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function DetailRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-start gap-3">
      <span className="text-slate-400 text-xs w-28 flex-shrink-0 mt-0.5">{label}</span>
      <span className="text-slate-800 flex-1">{value}</span>
    </div>
  );
}

// ── Tab: Permissions ──────────────────────────────────────────────────────────

function PermissionsTab({ role, updateMut }: {
  role: RoleSummary;
  updateMut: ReturnType<typeof useUpdateRole>;
}) {
  const { data: catalogue } = usePermissionsCatalogue();
  const [editing, setEditing] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set(role.permissions ?? []));
  const [error, setError] = useState<string | null>(null);
  const [groupSearch, setGroupSearch] = useState('');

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

  const filtered = useMemo(() => {
    if (!groupSearch) return grouped;
    const q = groupSearch.toLowerCase();
    return grouped
      .map(([g, perms]) => [g, perms.filter((p) => p.label.toLowerCase().includes(q) || p.key.toLowerCase().includes(q) || g.toLowerCase().includes(q))] as [string, PermissionDef[]])
      .filter(([, perms]) => perms.length > 0);
  }, [grouped, groupSearch]);

  function toggle(key: string) {
    if (role.isSystem) return;
    setSelected((s) => { const n = new Set(s); if (n.has(key)) n.delete(key); else n.add(key); return n; });
  }

  function toggleGroup(perms: PermissionDef[]) {
    if (role.isSystem) return;
    setSelected((s) => {
      const n = new Set(s);
      const all = perms.every((p) => n.has(p.key));
      for (const p of perms) { if (all) n.delete(p.key); else n.add(p.key); }
      return n;
    });
  }

  async function save() {
    setError(null);
    try {
      await updateMut.mutateAsync({ id: role.id, patch: { permissions: Array.from(selected) } });
      setEditing(false);
      toast({ title: 'Permissions updated' });
    } catch (e) {
      const err = e as { response?: { data?: { message?: string } } };
      setError(err.response?.data?.message ?? 'Save failed');
    }
  }

  const currentSet = editing ? selected : new Set(role.effectivePermissions ?? []);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div className="flex items-center gap-3">
          <input
            type="text"
            placeholder="Search permissions…"
            value={groupSearch}
            onChange={(e) => setGroupSearch(e.target.value)}
            className="px-3 py-2 text-sm border border-slate-200 rounded-lg w-56 focus:outline-none focus:ring-2 focus:ring-indigo-100"
          />
          <span className="text-xs text-slate-400">
            {currentSet.size} of {catalogue?.length ?? 0} permissions{editing ? ' (editing)' : ' (effective)'}
          </span>
        </div>
        {!role.isSystem && (
          <div className="flex gap-2">
            {editing ? (
              <>
                <button
                  onClick={() => { setEditing(false); setSelected(new Set(role.permissions ?? [])); setError(null); }}
                  className="px-3 py-1.5 text-sm border border-slate-200 rounded-lg hover:bg-slate-50 flex items-center gap-1"
                >
                  <X className="w-3.5 h-3.5" /> Cancel
                </button>
                <button
                  onClick={save}
                  disabled={updateMut.isPending}
                  className="px-3 py-1.5 text-sm bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 disabled:opacity-60 flex items-center gap-1"
                >
                  {updateMut.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                  Save
                </button>
              </>
            ) : (
              <button
                onClick={() => { setSelected(new Set(role.permissions ?? [])); setEditing(true); }}
                className="px-3 py-1.5 text-sm border border-slate-200 rounded-lg hover:bg-slate-50 flex items-center gap-1"
              >
                <Edit3 className="w-3.5 h-3.5" /> Edit permissions
              </button>
            )}
          </div>
        )}
      </div>

      {error && (
        <div className="text-sm text-red-700 bg-red-50 border border-red-100 rounded-lg px-3 py-2">{error}</div>
      )}

      {/* Inherited notice */}
      {!editing && role.parentName && (
        <div className="flex items-center gap-2 text-xs text-slate-500 bg-blue-50 border border-blue-100 rounded-lg px-3 py-2">
          <GitBranch className="w-3.5 h-3.5 text-blue-500" />
          Showing effective permissions including those inherited from <strong>{role.parentName}</strong>. Click "Edit permissions" to modify direct permissions only.
        </div>
      )}

      <div className="space-y-2">
        {filtered.map(([group, perms]) => {
          const grantedInGroup = perms.filter((p) => currentSet.has(p.key)).length;
          const allGranted = grantedInGroup === perms.length;
          const someGranted = grantedInGroup > 0;
          return (
            <div key={group} className="border border-slate-200 rounded-xl overflow-hidden">
              <div className="flex items-center justify-between px-4 py-2.5 bg-slate-50">
                <div className="flex items-center gap-2">
                  {editing && !role.isSystem && (
                    <button type="button" onClick={() => toggleGroup(perms)} className="flex-shrink-0">
                      {allGranted ? (
                        <div className="w-4 h-4 bg-indigo-600 border-2 border-indigo-600 rounded flex items-center justify-center">
                          <Check className="w-2.5 h-2.5 text-white" />
                        </div>
                      ) : someGranted ? (
                        <div className="w-4 h-4 border-2 border-indigo-400 rounded flex items-center justify-center">
                          <div className="w-2 h-0.5 bg-indigo-400" />
                        </div>
                      ) : (
                        <div className="w-4 h-4 border-2 border-slate-300 rounded" />
                      )}
                    </button>
                  )}
                  <span className="text-xs font-semibold text-slate-800">{group}</span>
                </div>
                <span className="text-[10px] text-slate-400">{grantedInGroup}/{perms.length}</span>
              </div>
              <div className="divide-y divide-slate-100">
                {perms.map((p) => {
                  const granted = currentSet.has(p.key);
                  const inheritedOnly = !editing && granted && !(role.permissions ?? []).includes(p.key);
                  return (
                    <div
                      key={p.key}
                      onClick={() => editing && toggle(p.key)}
                      className={cn('flex items-center gap-3 px-4 py-2.5', editing && !role.isSystem && 'cursor-pointer hover:bg-slate-50')}
                    >
                      {editing && !role.isSystem ? (
                        <div className={cn('w-4 h-4 rounded border-2 flex-shrink-0 flex items-center justify-center', granted ? 'bg-indigo-600 border-indigo-600' : 'border-slate-300')}>
                          {granted && <Check className="w-2.5 h-2.5 text-white" />}
                        </div>
                      ) : (
                        <div className={cn('w-4 h-4 rounded-full flex-shrink-0 flex items-center justify-center', granted ? (inheritedOnly ? 'bg-blue-100' : 'bg-emerald-100') : 'bg-slate-100')}>
                          {granted && <Check className={cn('w-2.5 h-2.5', inheritedOnly ? 'text-blue-600' : 'text-emerald-600')} />}
                        </div>
                      )}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <p className="text-xs font-medium text-slate-800">{p.label}</p>
                          <code className="text-[10px] text-slate-400">{p.key}</code>
                          {inheritedOnly && (
                            <span className="text-[10px] text-blue-500 flex items-center gap-0.5">
                              <GitBranch className="w-2.5 h-2.5" /> inherited
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-400 mt-0.5">{p.description}</p>
                      </div>
                      {p.risk && (
                        <span className={cn('text-[10px] px-1.5 py-0.5 rounded flex-shrink-0', {
                          'bg-red-50 text-red-700': p.risk === 'critical',
                          'bg-orange-50 text-orange-700': p.risk === 'high',
                          'bg-yellow-50 text-yellow-700': p.risk === 'medium',
                          'bg-slate-50 text-slate-500': p.risk === 'low',
                        })}>
                          {p.risk}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ── Tab: Users ────────────────────────────────────────────────────────────────

function UsersTab({ roleId }: { roleId: string }) {
  const { data: roleUsers, isLoading } = useRoleUsers(roleId);
  const assignMut = useAssignRoleToUser();
  const [assignEmail, setAssignEmail] = useState('');

  const users = roleUsers ?? [];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <h3 className="text-sm font-semibold text-slate-800">
          Assigned Users <span className="text-slate-400 font-normal">({users.length})</span>
        </h3>
      </div>

      {isLoading && (
        <div className="py-8 text-center text-sm text-slate-400">
          <Loader2 className="w-4 h-4 animate-spin mx-auto mb-1" />Loading…
        </div>
      )}

      {!isLoading && users.length === 0 && (
        <div className="card p-12 text-center">
          <Users className="w-10 h-10 text-slate-200 mx-auto mb-2" />
          <p className="text-sm font-medium text-slate-600">No users assigned to this role</p>
          <p className="text-xs text-slate-400 mt-1">Assign users via the IAM User detail page.</p>
        </div>
      )}

      <div className="divide-y divide-slate-100 card overflow-hidden">
        {users.map((ru) => {
          const u = ru.user;
          const color = getAvatarColor(u.firstName + ' ' + u.lastName);
          return (
            <div key={ru.id} className="flex items-center gap-3 px-4 py-3 hover:bg-slate-50">
              <div className={cn('w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold text-white flex-shrink-0', color)}>
                {u.avatarUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={u.avatarUrl} alt="" className="w-8 h-8 rounded-full object-cover" />
                ) : (
                  initials(u.firstName + ' ' + u.lastName)
                )}
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-slate-800 truncate">{u.firstName} {u.lastName}</p>
                <p className="text-xs text-slate-400 truncate">{u.email}</p>
              </div>
              {ru.businessUnit && (
                <span className="text-[10px] bg-slate-100 text-slate-500 rounded px-2 py-0.5 flex-shrink-0">{ru.businessUnit.name}</span>
              )}
              <div className="flex items-center gap-1 text-xs text-slate-400 flex-shrink-0">
                <Clock className="w-3 h-3" />
                {u.lastLoginAt ? formatRelativeTime(u.lastLoginAt) : 'never'}
              </div>
              <Link href={`/admin/users/${u.id}`} className="text-xs text-indigo-600 hover:underline flex-shrink-0 flex items-center gap-0.5">
                View <ChevronRight className="w-3 h-3" />
              </Link>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ── Tab: History ──────────────────────────────────────────────────────────────

function HistoryTab({ roleId }: { roleId: string }) {
  const { data: history, isLoading } = useRoleHistory(roleId);
  const entries: RoleChangeLogEntry[] = history ?? [];

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <History className="w-4 h-4 text-slate-400" />
        <h3 className="text-sm font-semibold text-slate-800">
          Immutable Audit Trail <span className="text-slate-400 font-normal">({entries.length} entries)</span>
        </h3>
      </div>

      {isLoading && (
        <div className="py-8 text-center text-sm text-slate-400">
          <Loader2 className="w-4 h-4 animate-spin mx-auto mb-1" />Loading…
        </div>
      )}

      {!isLoading && entries.length === 0 && (
        <div className="card p-12 text-center">
          <TrendingUp className="w-10 h-10 text-slate-200 mx-auto mb-2" />
          <p className="text-sm font-medium text-slate-600">No history yet</p>
          <p className="text-xs text-slate-400 mt-1">Changes to this role will appear here.</p>
        </div>
      )}

      <div className="relative">
        {/* Timeline line */}
        {entries.length > 0 && (
          <div className="absolute left-5 top-5 bottom-5 w-px bg-slate-200" />
        )}
        <div className="space-y-3">
          {entries.map((entry, i) => {
            const isFirst = i === 0;
            let diffLabel = '';
            if (entry.before && entry.after) {
              const b = entry.before as Record<string, unknown>;
              const a = entry.after as Record<string, unknown>;
              const changed = Object.keys(a).filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k]));
              diffLabel = changed.length > 0 ? `Changed: ${changed.join(', ')}` : '';
            }

            return (
              <div key={entry.id} className="flex gap-3 relative">
                {/* Node */}
                <div className={cn(
                  'w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0 z-10',
                  isFirst ? 'bg-indigo-100' : 'bg-white border border-slate-200',
                )}>
                  <GitCommit className={cn('w-4 h-4', isFirst ? 'text-indigo-600' : 'text-slate-400')} />
                </div>

                <div className="flex-1 card p-3 text-sm">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className={cn('text-[10px] px-1.5 py-0.5 rounded font-medium', actionBadge(entry.action))}>
                      {entry.action.replace(/_/g, ' ')}
                    </span>
                    <span className="text-xs text-slate-500">{formatRelativeTime(entry.createdAt)}</span>
                    {entry.ipAddress && (
                      <span className="text-[10px] text-slate-400 font-mono">{entry.ipAddress}</span>
                    )}
                  </div>
                  {diffLabel && <p className="text-xs text-slate-600 mt-1">{diffLabel}</p>}
                  {entry.notes && <p className="text-xs text-slate-500 mt-1 italic">{entry.notes}</p>}
                  <p className="text-[10px] text-slate-300 mt-1">{formatDate(entry.createdAt)}</p>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
