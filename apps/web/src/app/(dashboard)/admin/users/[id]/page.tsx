'use client';

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  ArrowLeft,
  Mail,
  Phone,
  MapPin,
  Building2,
  Shield,
  ShieldCheck,
  Key,
  Clock,
  Activity,
  Edit3,
  Save,
  X,
  Loader2,
  CheckCircle,
  Lock,
  UserX,
  ChevronRight,
  Monitor,
  Globe,
  RefreshCw,
  LogOut,
} from 'lucide-react';
import { cn, getAvatarColor, initials, formatDate, formatRelativeTime } from '@/lib/utils';
import { useUIStore } from '@/stores/ui-store';
import {
  useIamUserProfile,
  useUpdateIamUserProfile,
  useChangeIamUserStatus,
  useAssignIamRole,
  useUserSessions,
  useRevokeAllSessions,
  useLoginHistory,
  useDepartments,
  type IamUserStatus,
  type IamUser,
} from '@/hooks/api/use-iam';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api-client';
import { queryKeys } from '@/hooks/api/query-keys';

// ── Helpers ───────────────────────────────────────────────────

const STATUS_CLS: Record<string, string> = {
  ACTIVE:           'text-green-700 bg-green-50 border-green-200',
  PENDING_APPROVAL: 'text-yellow-700 bg-yellow-50 border-yellow-200',
  SUSPENDED:        'text-orange-700 bg-orange-50 border-orange-200',
  LOCKED:           'text-red-700 bg-red-50 border-red-200',
  DISABLED:         'text-slate-600 bg-slate-100 border-slate-200',
  OFFBOARDED:       'text-slate-600 bg-slate-100 border-slate-200',
  ARCHIVED:         'text-slate-400 bg-slate-50 border-slate-200',
};

// ── Section Card ──────────────────────────────────────────────

function SectionCard({
  title,
  icon: Icon,
  children,
  action,
}: {
  title: string;
  icon: React.ElementType;
  children: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div className="card">
      <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-100">
        <div className="flex items-center gap-2">
          <Icon className="w-4 h-4 text-slate-500" />
          <h3 className="text-sm font-semibold text-slate-700">{title}</h3>
        </div>
        {action}
      </div>
      <div className="p-5">{children}</div>
    </div>
  );
}

// ── Field Row ─────────────────────────────────────────────────

function FieldRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-start gap-3">
      <span className="text-xs text-slate-400 w-32 flex-shrink-0 pt-0.5">{label}</span>
      <span className="text-sm text-slate-700 font-medium flex-1">{value || <span className="text-slate-300">—</span>}</span>
    </div>
  );
}

// ── Edit Profile Form ─────────────────────────────────────────

function EditProfileForm({
  user,
  departments,
  onSave,
  onCancel,
  saving,
}: {
  user: IamUser;
  departments: Array<{ id: string; name: string }>;
  onSave: (data: Partial<IamUser>) => void;
  onCancel: () => void;
  saving: boolean;
}) {
  const [form, setForm] = useState({
    displayName:    user.displayName  ?? '',
    phone:          user.phone        ?? '',
    mobile:         user.mobile       ?? '',
    designation:    user.designation  ?? '',
    division:       user.division     ?? '',
    officeLocation: user.officeLocation ?? '',
    country:        user.country      ?? '',
    region:         user.region       ?? '',
    costCenter:     user.costCenter   ?? '',
    employeeNumber: user.employeeNumber ?? '',
    departmentId:   user.department?.id ?? '',
  });

  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3">
        {[
          ['Display Name', 'displayName', 'text'],
          ['Phone', 'phone', 'tel'],
          ['Mobile', 'mobile', 'tel'],
          ['Designation', 'designation', 'text'],
          ['Division', 'division', 'text'],
          ['Employee #', 'employeeNumber', 'text'],
          ['Office Location', 'officeLocation', 'text'],
          ['Country', 'country', 'text'],
          ['Region', 'region', 'text'],
          ['Cost Center', 'costCenter', 'text'],
        ].map(([label, key, type]) => (
          <div key={key}>
            <label className="form-label text-xs">{label}</label>
            <input
              type={type}
              value={(form as any)[key]}
              onChange={set(key)}
              className="form-input h-8 text-sm"
            />
          </div>
        ))}
        <div>
          <label className="form-label text-xs">Department</label>
          <select
            value={form.departmentId}
            onChange={set('departmentId')}
            className="form-input h-8 text-sm"
          >
            <option value="">— none —</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>{d.name}</option>
            ))}
          </select>
        </div>
      </div>
      <div className="flex items-center justify-end gap-2 pt-2">
        <button onClick={onCancel} className="btn btn-secondary text-xs h-8 gap-1">
          <X className="w-3.5 h-3.5" /> Cancel
        </button>
        <button
          disabled={saving}
          onClick={() => onSave({
            ...form,
            departmentId: form.departmentId || undefined,
          } as any)}
          className="btn btn-primary text-xs h-8 gap-1"
        >
          {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
          Save
        </button>
      </div>
    </div>
  );
}

// ── Page ──────────────────────────────────────────────────────

export default function UserDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router  = useRouter();
  const { setBreadcrumbs } = useUIStore();

  const { data: user, isLoading } = useIamUserProfile(id);
  const { data: sessions } = useUserSessions(id);
  const { data: loginHistory } = useLoginHistory(id, 10);
  const { data: departments } = useDepartments();

  // Roles list
  const { data: rolesData } = useQuery({
    queryKey: queryKeys.roles.all,
    queryFn: async () => {
      const { data } = await api.get<any>('/roles');
      return (data?.data ?? data) as Array<{ id: string; code: string; name: string }>;
    },
  });

  const updateProfile    = useUpdateIamUserProfile();
  const changeStatus     = useChangeIamUserStatus();
  const assignRole       = useAssignIamRole();
  const revokeAll        = useRevokeAllSessions();

  const [editing, setEditing]       = useState(false);
  const [activeTab, setActiveTab]   = useState<'profile' | 'sessions' | 'history' | 'security'>('profile');
  const [newRole, setNewRole]       = useState('');
  const [changingRole, setChangingRole] = useState(false);

  useEffect(() => {
    if (user) {
      setBreadcrumbs([
        { label: 'IAM',   href: '/admin/iam' },
        { label: 'Users', href: '/admin/users' },
        { label: user.fullName, href: `/admin/users/${id}` },
      ]);
    }
  }, [user, id, setBreadcrumbs]);

  if (isLoading) {
    return (
      <div className="max-w-[900px]">
        <div className="h-48 bg-slate-100 rounded-2xl animate-pulse mb-5" />
        <div className="grid grid-cols-2 gap-5">
          <div className="h-64 bg-slate-100 rounded-2xl animate-pulse" />
          <div className="h-64 bg-slate-100 rounded-2xl animate-pulse" />
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="max-w-[900px] text-center py-16">
        <p className="text-slate-400">User not found.</p>
        <Link href="/admin/users" className="btn btn-secondary mt-4">Back to users</Link>
      </div>
    );
  }

  return (
    <div className="max-w-[1000px] space-y-5">
      {/* Back */}
      <Link href="/admin/users" className="flex items-center gap-1 text-sm text-slate-500 hover:text-indigo-600 w-fit">
        <ArrowLeft className="w-4 h-4" />
        User Directory
      </Link>

      {/* Hero card */}
      <div className="card p-6">
        <div className="flex items-start gap-5">
          <div
            className={cn(
              'w-16 h-16 rounded-2xl flex items-center justify-center text-white text-xl font-bold flex-shrink-0',
              getAvatarColor(user.fullName),
            )}
          >
            {initials(user.fullName)}
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-start justify-between gap-4 flex-wrap">
              <div>
                <h1 className="text-xl font-bold text-slate-800">{user.fullName}</h1>
                <p className="text-sm text-slate-500">{user.email}</p>
                {user.designation && (
                  <p className="text-sm text-slate-400 mt-0.5">{user.designation}{user.department ? ` · ${user.department.name}` : ''}</p>
                )}
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                {/* Status badge */}
                <span className={cn(
                  'inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1 rounded-full border',
                  STATUS_CLS[user.iamStatus] ?? 'text-slate-600 bg-slate-100',
                )}>
                  <span className="w-1.5 h-1.5 rounded-full bg-current" />
                  {user.iamStatus?.replace(/_/g, ' ')}
                </span>
                {/* MFA badge */}
                {user.mfaEnabled ? (
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-green-700 bg-green-50 border border-green-200 px-2.5 py-1 rounded-full">
                    <ShieldCheck className="w-3.5 h-3.5" /> MFA On
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-orange-700 bg-orange-50 border border-orange-200 px-2.5 py-1 rounded-full">
                    <Shield className="w-3.5 h-3.5" /> No MFA
                  </span>
                )}
              </div>
            </div>

            {/* Quick stats */}
            <div className="flex flex-wrap gap-5 mt-4 pt-4 border-t border-slate-100">
              <div>
                <p className="text-xs text-slate-400">Role</p>
                <p className="text-sm font-semibold text-slate-700 mt-0.5">
                  {user.roleName ?? user.role ?? 'Not assigned'}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-400">Last Login</p>
                <p className="text-sm font-semibold text-slate-700 mt-0.5">
                  {user.lastLoginAt ? formatRelativeTime(user.lastLoginAt) : 'Never'}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-400">Account Type</p>
                <p className="text-sm font-semibold text-slate-700 mt-0.5">{user.accountType}</p>
              </div>
              <div>
                <p className="text-xs text-slate-400">Auth Method</p>
                <p className="text-sm font-semibold text-slate-700 mt-0.5">{user.authMethod}</p>
              </div>
              <div>
                <p className="text-xs text-slate-400">Member since</p>
                <p className="text-sm font-semibold text-slate-700 mt-0.5">{formatDate(user.createdAt)}</p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 border-b border-slate-200">
        {(['profile', 'sessions', 'history', 'security'] as const).map((tab) => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            className={cn(
              'px-4 py-2 text-sm font-medium capitalize border-b-2 -mb-px transition-colors',
              activeTab === tab
                ? 'border-indigo-600 text-indigo-700'
                : 'border-transparent text-slate-500 hover:text-slate-700',
            )}
          >
            {tab === 'history' ? 'Login History' : tab.charAt(0).toUpperCase() + tab.slice(1)}
          </button>
        ))}
      </div>

      {/* Tab: Profile */}
      {activeTab === 'profile' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <SectionCard
            title="Personal Info"
            icon={Mail}
            action={
              <button
                onClick={() => setEditing(!editing)}
                className="flex items-center gap-1 text-xs text-indigo-600 hover:text-indigo-800"
              >
                <Edit3 className="w-3.5 h-3.5" />
                {editing ? 'Cancel' : 'Edit'}
              </button>
            }
          >
            {editing ? (
              <EditProfileForm
                user={user}
                departments={departments ?? []}
                onSave={async (data) => {
                  await updateProfile.mutateAsync({ userId: user.userId, ...data });
                  setEditing(false);
                }}
                onCancel={() => setEditing(false)}
                saving={updateProfile.isPending}
              />
            ) : (
              <div className="space-y-3">
                <FieldRow label="Display Name"  value={user.displayName} />
                <FieldRow label="Phone"         value={user.phone} />
                <FieldRow label="Mobile"        value={user.mobile} />
                <FieldRow label="Office"        value={user.officeLocation} />
                <FieldRow label="Country"       value={user.country} />
                <FieldRow label="Region"        value={user.region} />
              </div>
            )}
          </SectionCard>

          <SectionCard title="Organization" icon={Building2}>
            <div className="space-y-3">
              <FieldRow label="Employee #"    value={user.employeeNumber} />
              <FieldRow label="Designation"   value={user.designation} />
              <FieldRow label="Department"    value={user.department?.name} />
              <FieldRow label="Division"      value={user.division} />
              <FieldRow label="Cost Center"   value={user.costCenter} />
              <FieldRow label="Manager"       value={user.manager ? `${user.manager.name} (${user.manager.email})` : null} />
            </div>
          </SectionCard>

          <SectionCard title="Role Assignment" icon={Shield}>
            <div className="space-y-3">
              <FieldRow label="Current Role"  value={user.roleName ?? user.role} />
              <div>
                <label className="form-label text-xs">Change Role</label>
                <div className="flex gap-2">
                  <select
                    value={newRole}
                    onChange={(e) => setNewRole(e.target.value)}
                    className="form-input h-8 text-sm flex-1"
                  >
                    <option value="">— select role —</option>
                    {(rolesData ?? []).map((r) => (
                      <option key={r.id} value={r.id}>{r.name}</option>
                    ))}
                  </select>
                  <button
                    disabled={!newRole || changingRole}
                    onClick={async () => {
                      if (!newRole) return;
                      setChangingRole(true);
                      try {
                        await assignRole.mutateAsync({ userId: user.userId, roleId: newRole });
                        setNewRole('');
                      } finally {
                        setChangingRole(false);
                      }
                    }}
                    className="btn btn-primary h-8 px-3 text-xs"
                  >
                    {changingRole ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Assign'}
                  </button>
                </div>
              </div>
            </div>
          </SectionCard>

          <SectionCard title="Account Status" icon={Lock}>
            <div className="space-y-3">
              <FieldRow label="IAM Status"    value={user.iamStatus?.replace(/_/g, ' ')} />
              <FieldRow label="Login Attempts" value={user.loginAttempts?.toString()} />
              <FieldRow label="Pwd Expires"   value={user.passwordExpiryAt ? formatDate(user.passwordExpiryAt) : 'No expiry'} />
              <FieldRow label="Last Pwd Change" value={user.lastPasswordChange ? formatDate(user.lastPasswordChange) : null} />
              <div className="pt-2 flex flex-wrap gap-2">
                {user.iamStatus === 'ACTIVE' && (
                  <>
                    <button
                      onClick={() => void changeStatus.mutateAsync({ userId: user.userId, status: 'SUSPENDED' })}
                      disabled={changeStatus.isPending}
                      className="btn btn-secondary text-xs h-8 gap-1 text-orange-600 border-orange-200 hover:bg-orange-50"
                    >
                      <UserX className="w-3.5 h-3.5" /> Suspend
                    </button>
                    <button
                      onClick={() => void changeStatus.mutateAsync({ userId: user.userId, status: 'LOCKED' })}
                      disabled={changeStatus.isPending}
                      className="btn btn-secondary text-xs h-8 gap-1 text-red-600 border-red-200 hover:bg-red-50"
                    >
                      <Lock className="w-3.5 h-3.5" /> Lock
                    </button>
                  </>
                )}
                {(user.iamStatus === 'SUSPENDED' || user.iamStatus === 'LOCKED') && (
                  <button
                    onClick={() => void changeStatus.mutateAsync({ userId: user.userId, status: 'ACTIVE' })}
                    disabled={changeStatus.isPending}
                    className="btn btn-primary text-xs h-8 gap-1"
                  >
                    <CheckCircle className="w-3.5 h-3.5" /> Reactivate
                  </button>
                )}
              </div>
            </div>
          </SectionCard>
        </div>
      )}

      {/* Tab: Sessions */}
      {activeTab === 'sessions' && (
        <SectionCard
          title="Active Sessions"
          icon={Monitor}
          action={
            <button
              onClick={() => void revokeAll.mutateAsync(user.userId)}
              disabled={revokeAll.isPending}
              className="flex items-center gap-1 text-xs text-red-600 hover:text-red-700"
            >
              <LogOut className="w-3.5 h-3.5" />
              {revokeAll.isPending ? 'Logging out…' : 'Logout all devices'}
            </button>
          }
        >
          {!sessions || sessions.length === 0 ? (
            <p className="text-sm text-slate-400 text-center py-6">No active sessions</p>
          ) : (
            <div className="space-y-3">
              {sessions.map((s) => (
                <div key={s.id} className="flex items-start gap-3 p-3 rounded-xl border border-slate-100 hover:border-slate-200">
                  <Monitor className="w-5 h-5 text-slate-400 mt-0.5 flex-shrink-0" />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-slate-700">
                      {s.deviceName ?? 'Unknown device'}
                      {s.isTrusted && (
                        <span className="ml-2 text-xs text-green-600 bg-green-50 px-1.5 py-0.5 rounded">trusted</span>
                      )}
                    </p>
                    <p className="text-xs text-slate-400 mt-0.5 truncate">{s.userAgent ?? 'Unknown browser'}</p>
                    <p className="text-xs text-slate-400">
                      {s.ipAddress ?? 'Unknown IP'} · Last active {formatRelativeTime(s.lastActiveAt)}
                    </p>
                  </div>
                  <div className="text-right flex-shrink-0">
                    <p className="text-xs text-slate-400">Expires</p>
                    <p className="text-xs font-medium text-slate-600">{formatDate(s.expiresAt)}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </SectionCard>
      )}

      {/* Tab: Login History */}
      {activeTab === 'history' && (
        <SectionCard title="Login History" icon={Activity}>
          {!loginHistory || loginHistory.length === 0 ? (
            <p className="text-sm text-slate-400 text-center py-6">No login history</p>
          ) : (
            <div className="space-y-2">
              {loginHistory.map((entry) => (
                <div
                  key={entry.id}
                  className={cn(
                    'flex items-center gap-3 p-3 rounded-xl border',
                    entry.success ? 'border-green-100 bg-green-50/40' : 'border-red-100 bg-red-50/40',
                  )}
                >
                  {entry.success ? (
                    <CheckCircle className="w-4 h-4 text-green-500 flex-shrink-0" />
                  ) : (
                    <X className="w-4 h-4 text-red-500 flex-shrink-0" />
                  )}
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-slate-700">
                      {entry.success ? 'Successful login' : `Failed — ${entry.failureReason ?? 'unknown'}`}
                    </p>
                    <p className="text-xs text-slate-400">
                      {entry.ipAddress ?? 'Unknown IP'}
                      {entry.city && ` · ${entry.city}`}
                      {entry.country && `, ${entry.country}`}
                      {entry.mfaUsed && ' · MFA used'}
                    </p>
                  </div>
                  <span className="text-xs text-slate-400 flex-shrink-0">
                    {formatRelativeTime(entry.createdAt)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </SectionCard>
      )}

      {/* Tab: Security */}
      {activeTab === 'security' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <SectionCard title="Authentication" icon={Key}>
            <div className="space-y-3">
              <FieldRow label="MFA Status"        value={user.mfaEnabled ? '✓ Enabled' : '✗ Disabled'} />
              <FieldRow label="Auth Method"        value={user.authMethod} />
              <FieldRow label="Identity Provider"  value={user.identityProvider} />
              <FieldRow label="Session Timeout"    value={`${user.sessionTimeout}s`} />
            </div>
          </SectionCard>
          <SectionCard title="Access Policy" icon={Shield}>
            <div className="space-y-3">
              <FieldRow label="Account Type"      value={user.accountType} />
              <FieldRow label="Login Attempts"    value={user.loginAttempts?.toString()} />
              <FieldRow label="Pwd Expiry Date"   value={user.passwordExpiryAt ? formatDate(user.passwordExpiryAt) : '—'} />
              <FieldRow label="Last Pwd Change"   value={user.lastPasswordChange ? formatDate(user.lastPasswordChange) : '—'} />
            </div>
          </SectionCard>
        </div>
      )}
    </div>
  );
}
