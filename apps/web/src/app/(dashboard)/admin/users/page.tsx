'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  Search,
  MoreHorizontal,
  CheckCircle,
  XCircle,
  UserPlus,
  Mail,
  Shield,
  X,
  Loader2,
  AlertCircle,
  Filter,
  Download,
  ChevronLeft,
  ChevronRight,
  Lock,
  Clock,
  UserX,
  Archive,
  RefreshCw,
  SlidersHorizontal,
} from 'lucide-react';
import { cn, getAvatarColor, initials, formatDate, formatRelativeTime } from '@/lib/utils';
import { useUIStore } from '@/stores/ui-store';
import {
  useIamUsers,
  useChangeIamUserStatus,
  useDepartments,
  type IamUserStatus,
  type IamUser,
} from '@/hooks/api/use-iam';
import { useInviteUser } from '@/hooks/api/use-live-data';

// ── Constants ─────────────────────────────────────────────────

const STATUS_CONFIG: Record<
  IamUserStatus,
  { label: string; icon: React.ElementType; cls: string; dotCls: string }
> = {
  ACTIVE:           { label: 'Active',           icon: CheckCircle,  cls: 'text-green-700 bg-green-50',    dotCls: 'bg-green-500' },
  PENDING_APPROVAL: { label: 'Pending',           icon: Clock,        cls: 'text-yellow-700 bg-yellow-50',  dotCls: 'bg-yellow-400' },
  SUSPENDED:        { label: 'Suspended',         icon: XCircle,      cls: 'text-orange-700 bg-orange-50',  dotCls: 'bg-orange-400' },
  LOCKED:           { label: 'Locked',            icon: Lock,         cls: 'text-red-700 bg-red-50',        dotCls: 'bg-red-500' },
  DISABLED:         { label: 'Disabled',          icon: UserX,        cls: 'text-slate-600 bg-slate-100',   dotCls: 'bg-slate-400' },
  OFFBOARDED:       { label: 'Offboarded',        icon: UserX,        cls: 'text-slate-600 bg-slate-100',   dotCls: 'bg-slate-400' },
  ARCHIVED:         { label: 'Archived',          icon: Archive,      cls: 'text-slate-500 bg-slate-50',    dotCls: 'bg-slate-300' },
};

const ALL_STATUSES: IamUserStatus[] = [
  'ACTIVE', 'PENDING_APPROVAL', 'SUSPENDED', 'LOCKED', 'DISABLED', 'OFFBOARDED', 'ARCHIVED',
];

const NEXT_ACTIONS: Record<IamUserStatus, Array<{ label: string; to: IamUserStatus; cls?: string }>> = {
  ACTIVE:           [{ label: 'Suspend',   to: 'SUSPENDED', cls: 'text-orange-600' },
                     { label: 'Lock',      to: 'LOCKED',    cls: 'text-red-600' },
                     { label: 'Offboard',  to: 'OFFBOARDED', cls: 'text-slate-600' }],
  PENDING_APPROVAL: [{ label: 'Activate',  to: 'ACTIVE' }, { label: 'Disable', to: 'DISABLED', cls: 'text-slate-500' }],
  SUSPENDED:        [{ label: 'Reactivate', to: 'ACTIVE' }, { label: 'Disable', to: 'DISABLED', cls: 'text-slate-500' }],
  LOCKED:           [{ label: 'Unlock',    to: 'ACTIVE' }],
  DISABLED:         [{ label: 'Activate',  to: 'ACTIVE' }, { label: 'Archive', to: 'ARCHIVED', cls: 'text-slate-500' }],
  OFFBOARDED:       [{ label: 'Archive',   to: 'ARCHIVED' }],
  ARCHIVED:         [],
};

// ── Status Badge ──────────────────────────────────────────────

function StatusBadge({ status }: { status: IamUserStatus | string }) {
  const cfg = STATUS_CONFIG[status as IamUserStatus] ?? {
    label: status,
    icon: CheckCircle,
    cls: 'text-slate-600 bg-slate-100',
    dotCls: 'bg-slate-400',
  };
  return (
    <span className={cn('inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full', cfg.cls)}>
      <span className={cn('w-1.5 h-1.5 rounded-full', cfg.dotCls)} />
      {cfg.label}
    </span>
  );
}

// ── Page ──────────────────────────────────────────────────────

const PAGE_SIZE = 25;

export default function UsersPage() {
  const { setBreadcrumbs } = useUIStore();
  const [search, setSearch]         = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatus]   = useState<IamUserStatus | ''>('');
  const [deptFilter, setDeptFilter] = useState('');
  const [page, setPage]             = useState(0);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [openRowId, setOpenRowId]   = useState<string | null>(null);
  const rowMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setBreadcrumbs([
      { label: 'Admin',  href: '/admin' },
      { label: 'IAM',    href: '/admin/iam' },
      { label: 'Users',  href: '/admin/users' },
    ]);
  }, [setBreadcrumbs]);

  // Debounce search
  useEffect(() => {
    const t = setTimeout(() => { setDebouncedSearch(search); setPage(0); }, 350);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => { setPage(0); }, [statusFilter, deptFilter]);

  // Close row menu on outside click
  useEffect(() => {
    if (!openRowId) return;
    const h = (e: MouseEvent) => {
      if (rowMenuRef.current && !rowMenuRef.current.contains(e.target as Node))
        setOpenRowId(null);
    };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, [openRowId]);

  const { data: usersData, isLoading, isError, refetch, isFetching } = useIamUsers({
    search: debouncedSearch || undefined,
    status: statusFilter || undefined,
    departmentId: deptFilter || undefined,
    skip: page * PAGE_SIZE,
    limit: PAGE_SIZE,
  });

  const { data: departments } = useDepartments();
  const changeStatus = useChangeIamUserStatus();
  const inviteUser   = useInviteUser();

  const users = usersData?.data ?? [];
  const total = usersData?.total ?? 0;
  const totalPages = Math.ceil(total / PAGE_SIZE);

  async function handleStatusChange(user: IamUser, to: IamUserStatus) {
    setOpenRowId(null);
    try {
      await changeStatus.mutateAsync({ userId: user.userId, status: to });
    } catch (err: any) {
      alert(err?.response?.data?.message ?? err.message ?? 'Failed to change status');
    }
  }

  return (
    <div className="max-w-[1400px] space-y-5">
      {/* Header */}
      <div className="flex items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-sm text-slate-500 mb-1">
            <Link href="/admin/iam" className="hover:text-indigo-600">IAM</Link>
            <ChevronRight className="w-3 h-3" />
            <span>User Directory</span>
          </div>
          <h1 className="heading-1">User Directory</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            {isLoading ? 'Loading…' : `${total} total users`}
            {isError && ' · offline preview'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => void refetch()}
            disabled={isFetching}
            className="btn btn-secondary gap-2 text-sm h-9"
          >
            <RefreshCw className={cn('w-4 h-4', isFetching && 'animate-spin')} />
          </button>
          <button
            onClick={() => setInviteOpen(true)}
            className="btn btn-primary gap-2 text-sm"
          >
            <UserPlus className="w-4 h-4" />
            Invite User
          </button>
        </div>
      </div>

      <InviteUserDialog
        open={inviteOpen}
        onClose={() => setInviteOpen(false)}
        onInvite={async (payload) => {
          await inviteUser.mutateAsync(payload);
          setInviteOpen(false);
        }}
        submitting={inviteUser.isPending}
        error={(inviteUser.error as any)?.message ?? null}
      />

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
          <input
            type="text"
            placeholder="Search by name or email…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="form-input pl-9 h-9 text-sm"
          />
          {search && (
            <button onClick={() => setSearch('')} className="absolute right-2.5 top-1/2 -translate-y-1/2">
              <X className="w-3.5 h-3.5 text-slate-400 hover:text-slate-600" />
            </button>
          )}
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatus(e.target.value as IamUserStatus | '')}
          className="form-input h-9 text-sm py-0 w-auto"
        >
          <option value="">All Statuses</option>
          {ALL_STATUSES.map((s) => (
            <option key={s} value={s}>{STATUS_CONFIG[s].label}</option>
          ))}
        </select>
        <select
          value={deptFilter}
          onChange={(e) => setDeptFilter(e.target.value)}
          className="form-input h-9 text-sm py-0 w-auto"
        >
          <option value="">All Departments</option>
          {(departments ?? []).map((d) => (
            <option key={d.id} value={d.id}>{d.name}</option>
          ))}
        </select>
        <button
          onClick={() => setShowFilters(!showFilters)}
          className={cn(
            'btn btn-secondary gap-2 text-sm h-9',
            showFilters && 'bg-indigo-50 border-indigo-300 text-indigo-700',
          )}
        >
          <SlidersHorizontal className="w-4 h-4" />
          Filters
        </button>
      </div>

      {/* Table */}
      <div className="card overflow-hidden">
        <table className="data-table">
          <thead>
            <tr>
              <th>User</th>
              <th>Status</th>
              <th>Role</th>
              <th>Department</th>
              <th>MFA</th>
              <th>Last Login</th>
              <th>Joined</th>
              <th className="w-10"></th>
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              [...Array(8)].map((_, i) => (
                <tr key={i}>
                  {[...Array(8)].map((_, j) => (
                    <td key={j}><div className="h-4 bg-slate-100 rounded animate-pulse" /></td>
                  ))}
                </tr>
              ))
            ) : users.length === 0 ? (
              <tr>
                <td colSpan={8} className="text-center text-sm text-slate-400 py-12">
                  No users match the current filters.
                </td>
              </tr>
            ) : (
              users.map((user) => (
                <tr
                  key={user.userId}
                  className={cn(
                    user.iamStatus === 'ARCHIVED' && 'opacity-50',
                    user.iamStatus === 'OFFBOARDED' && 'opacity-70',
                  )}
                >
                  {/* User cell */}
                  <td>
                    <div className="flex items-center gap-3">
                      <div
                        className={cn(
                          'w-8 h-8 rounded-full flex items-center justify-center text-white text-xs font-bold flex-shrink-0',
                          getAvatarColor(user.fullName),
                        )}
                      >
                        {initials(user.fullName)}
                      </div>
                      <div className="min-w-0">
                        <Link
                          href={`/admin/users/${user.userId}`}
                          className="text-sm font-medium text-slate-800 hover:text-indigo-600 truncate block"
                        >
                          {user.fullName}
                        </Link>
                        <p className="text-xs text-slate-400 flex items-center gap-1 truncate">
                          <Mail className="w-3 h-3 flex-shrink-0" />
                          {user.email}
                        </p>
                        {user.designation && (
                          <p className="text-xs text-slate-400 truncate">{user.designation}</p>
                        )}
                      </div>
                    </div>
                  </td>

                  {/* Status */}
                  <td><StatusBadge status={user.iamStatus} /></td>

                  {/* Role */}
                  <td>
                    {user.roleName ? (
                      <span className="text-xs font-medium text-slate-600 bg-slate-100 px-2 py-0.5 rounded">
                        {user.roleName}
                      </span>
                    ) : (
                      <span className="text-xs text-slate-400">—</span>
                    )}
                  </td>

                  {/* Department */}
                  <td>
                    {user.department ? (
                      <span className="text-xs text-slate-600 truncate max-w-[120px] block">
                        {user.department.name}
                      </span>
                    ) : (
                      <span className="text-xs text-slate-400">—</span>
                    )}
                  </td>

                  {/* MFA */}
                  <td>
                    {user.mfaEnabled ? (
                      <span className="flex items-center gap-1 text-xs text-green-700">
                        <Shield className="w-3.5 h-3.5 text-green-500" /> On
                      </span>
                    ) : (
                      <span className="flex items-center gap-1 text-xs text-slate-400">
                        <Shield className="w-3.5 h-3.5" /> Off
                      </span>
                    )}
                  </td>

                  {/* Last Login */}
                  <td className="text-sm text-slate-500">
                    {user.lastLoginAt ? formatRelativeTime(user.lastLoginAt) : 'Never'}
                  </td>

                  {/* Joined */}
                  <td className="text-sm text-slate-500">{formatDate(user.createdAt)}</td>

                  {/* Actions */}
                  <td className="relative">
                    <button
                      onClick={() => setOpenRowId(openRowId === user.userId ? null : user.userId)}
                      className="p-1 rounded text-slate-400 hover:text-slate-600 hover:bg-slate-100"
                    >
                      <MoreHorizontal className="w-4 h-4" />
                    </button>
                    {openRowId === user.userId && (
                      <div
                        ref={rowMenuRef}
                        className="absolute right-4 top-8 z-20 w-48 rounded-xl border border-slate-200 bg-white shadow-xl py-1"
                      >
                        <Link
                          href={`/admin/users/${user.userId}`}
                          className="block w-full text-left px-3 py-1.5 text-xs text-slate-600 hover:bg-slate-50"
                          onClick={() => setOpenRowId(null)}
                        >
                          View profile
                        </Link>
                        <div className="border-t border-slate-100 my-1" />
                        {(NEXT_ACTIONS[user.iamStatus] ?? []).map((action) => (
                          <button
                            key={action.to}
                            className={cn(
                              'w-full text-left px-3 py-1.5 text-xs hover:bg-slate-50',
                              action.cls ?? 'text-slate-600',
                            )}
                            disabled={changeStatus.isPending}
                            onClick={() => void handleStatusChange(user, action.to)}
                          >
                            {action.label}
                          </button>
                        ))}
                        <div className="border-t border-slate-100 my-1" />
                        <button
                          className="w-full text-left px-3 py-1.5 text-xs text-slate-600 hover:bg-slate-50"
                          onClick={() => {
                            setOpenRowId(null);
                            window.location.href = `mailto:${user.email}`;
                          }}
                        >
                          Send email
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between">
          <p className="text-sm text-slate-500">
            Showing {page * PAGE_SIZE + 1}–{Math.min((page + 1) * PAGE_SIZE, total)} of {total}
          </p>
          <div className="flex items-center gap-2">
            <button
              disabled={page === 0}
              onClick={() => setPage((p) => p - 1)}
              className="btn btn-secondary h-8 w-8 p-0 disabled:opacity-40"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="text-sm text-slate-600 font-medium">
              {page + 1} / {totalPages}
            </span>
            <button
              disabled={page >= totalPages - 1}
              onClick={() => setPage((p) => p + 1)}
              className="btn btn-secondary h-8 w-8 p-0 disabled:opacity-40"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// ── InviteUserDialog ──────────────────────────────────────────

function InviteUserDialog({
  open,
  onClose,
  onInvite,
  submitting,
  error,
}: {
  open: boolean;
  onClose: () => void;
  onInvite: (p: { email: string; role?: string }) => Promise<void>;
  submitting: boolean;
  error: string | null;
}) {
  const [email, setEmail] = useState('');
  const [role, setRole]   = useState('READ_ONLY');

  useEffect(() => {
    if (open) { setEmail(''); setRole('READ_ONLY'); }
  }, [open]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm">
      <div className="w-[440px] max-w-[92vw] rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
          <div>
            <h3 className="text-base font-semibold text-slate-800">Invite User</h3>
            <p className="text-xs text-slate-400 mt-0.5">
              They'll receive a setup link by email
            </p>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="px-5 py-4 space-y-4">
          <div>
            <label className="form-label">Email Address</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="user@company.com"
              className="form-input"
              autoFocus
            />
          </div>
          <div>
            <label className="form-label">Initial Role</label>
            <select value={role} onChange={(e) => setRole(e.target.value)} className="form-input">
              <option value="READ_ONLY">Viewer (read-only)</option>
              <option value="CONTROL_OWNER">Control Owner</option>
              <option value="AUDITOR">Auditor</option>
              <option value="COMPLIANCE_MANAGER">Compliance Manager</option>
              <option value="GRC_ADMIN">GRC Admin</option>
              <option value="TENANT_ADMIN">Tenant Admin</option>
            </select>
          </div>
          {error && (
            <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" />
              {error}
            </div>
          )}
        </div>
        <div className="flex items-center justify-end gap-2 px-5 py-3 border-t border-slate-100 bg-slate-50 rounded-b-2xl">
          <button onClick={onClose} className="btn btn-secondary text-xs h-8 px-3">Cancel</button>
          <button
            disabled={submitting || !email.includes('@')}
            onClick={() => void onInvite({ email: email.trim().toLowerCase(), role })}
            className="btn btn-primary text-xs h-8 px-3 gap-1.5"
          >
            {submitting ? (
              <><Loader2 className="w-3.5 h-3.5 animate-spin" />Sending…</>
            ) : (
              <><Mail className="w-3.5 h-3.5" />Send Invite</>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
