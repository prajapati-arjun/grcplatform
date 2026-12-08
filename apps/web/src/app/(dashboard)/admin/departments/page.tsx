'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Building2,
  Plus,
  Edit3,
  Trash2,
  Users,
  ChevronRight,
  FolderOpen,
  FolderTree,
  X,
  Loader2,
  AlertCircle,
  CheckCircle,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useUIStore } from '@/stores/ui-store';
import {
  useDepartments,
  useCreateDepartment,
  useUpdateDepartment,
  useDeleteDepartment,
  type Department,
} from '@/hooks/api/use-iam';

// ── Department Tree ───────────────────────────────────────────

function buildTree(depts: Department[]): (Department & { children: Department[] })[] {
  const map = new Map<string, Department & { children: Department[] }>();
  const roots: (Department & { children: Department[] })[] = [];

  depts.forEach((d) => map.set(d.id, { ...d, children: [] }));
  map.forEach((d) => {
    if (d.parentId && map.has(d.parentId)) {
      map.get(d.parentId)!.children.push(d);
    } else {
      roots.push(d);
    }
  });
  return roots;
}

function DeptRow({
  dept,
  level,
  onEdit,
  onDelete,
  deleting,
}: {
  dept: Department & { children: Department[] };
  level: number;
  onEdit: (d: Department) => void;
  onDelete: (id: string) => void;
  deleting: boolean;
}) {
  const [expanded, setExpanded] = useState(true);

  return (
    <>
      <tr className="group">
        <td>
          <div className="flex items-center gap-2" style={{ paddingLeft: `${level * 20}px` }}>
            {dept.children.length > 0 ? (
              <button
                onClick={() => setExpanded(!expanded)}
                className="w-5 h-5 flex items-center justify-center text-slate-400 hover:text-slate-600"
              >
                {expanded ? (
                  <FolderOpen className="w-4 h-4" />
                ) : (
                  <FolderTree className="w-4 h-4" />
                )}
              </button>
            ) : (
              <span className="w-5 h-5 flex items-center justify-center">
                <Building2 className="w-3.5 h-3.5 text-slate-400" />
              </span>
            )}
            <span className="text-sm font-medium text-slate-800">{dept.name}</span>
            {dept.code && (
              <span className="text-xs text-slate-400 bg-slate-100 px-1.5 py-0.5 rounded font-mono">
                {dept.code}
              </span>
            )}
            {!dept.isActive && (
              <span className="text-xs text-slate-400 bg-slate-100 px-1.5 py-0.5 rounded">inactive</span>
            )}
          </div>
        </td>
        <td className="text-sm text-slate-500 truncate max-w-[200px]">
          {dept.description ?? '—'}
        </td>
        <td>
          {dept.head ? (
            <span className="text-sm text-slate-600">{dept.head.name}</span>
          ) : (
            <span className="text-sm text-slate-300">—</span>
          )}
        </td>
        <td>
          <div className="flex items-center gap-1 text-sm text-slate-600">
            <Users className="w-3.5 h-3.5 text-slate-400" />
            {dept.memberCount}
          </div>
        </td>
        <td>
          <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
            <button
              onClick={() => onEdit(dept)}
              className="p-1 rounded text-slate-400 hover:text-indigo-600 hover:bg-indigo-50"
              title="Edit"
            >
              <Edit3 className="w-3.5 h-3.5" />
            </button>
            <button
              disabled={deleting || dept.memberCount > 0 || (dept.childCount ?? 0) > 0}
              onClick={() => {
                if (confirm(`Delete department "${dept.name}"?`)) onDelete(dept.id);
              }}
              className="p-1 rounded text-slate-400 hover:text-red-600 hover:bg-red-50 disabled:opacity-30 disabled:cursor-not-allowed"
              title={dept.memberCount > 0 ? 'Has members — cannot delete' : 'Delete'}
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </td>
      </tr>
      {expanded &&
        dept.children.map((child) => (
          <DeptRow
            key={child.id}
            dept={child as any}
            level={level + 1}
            onEdit={onEdit}
            onDelete={onDelete}
            deleting={deleting}
          />
        ))}
    </>
  );
}

// ── Department Form Dialog ────────────────────────────────────

function DeptDialog({
  open,
  editing,
  departments,
  onClose,
  onSave,
  saving,
  error,
}: {
  open: boolean;
  editing: Department | null;
  departments: Department[];
  onClose: () => void;
  onSave: (data: any) => void;
  saving: boolean;
  error: string | null;
}) {
  const [form, setForm] = useState({
    name: '', code: '', description: '', parentId: '', headUserId: '', costCenter: '',
  });

  useEffect(() => {
    if (open) {
      setForm({
        name:        editing?.name        ?? '',
        code:        editing?.code        ?? '',
        description: editing?.description ?? '',
        parentId:    editing?.parentId    ?? '',
        headUserId:  editing?.head?.id    ?? '',
        costCenter:  editing?.costCenter  ?? '',
      });
    }
  }, [open, editing]);

  if (!open) return null;

  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm">
      <div className="w-[500px] max-w-[94vw] rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
          <h3 className="text-base font-semibold text-slate-800">
            {editing ? 'Edit Department' : 'New Department'}
          </h3>
          <button onClick={onClose} className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="px-5 py-4 space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="form-label">Name *</label>
              <input value={form.name} onChange={set('name')} className="form-input" placeholder="Engineering" autoFocus />
            </div>
            <div>
              <label className="form-label">Code</label>
              <input value={form.code} onChange={set('code')} className="form-input font-mono" placeholder="ENG" />
            </div>
          </div>
          <div>
            <label className="form-label">Description</label>
            <textarea value={form.description} onChange={set('description')} className="form-input" rows={2} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="form-label">Parent Department</label>
              <select value={form.parentId} onChange={set('parentId')} className="form-input">
                <option value="">— root level —</option>
                {departments.filter((d) => d.id !== editing?.id).map((d) => (
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="form-label">Cost Center</label>
              <input value={form.costCenter} onChange={set('costCenter')} className="form-input" placeholder="CC-001" />
            </div>
          </div>
          {error && (
            <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" />
              {error}
            </div>
          )}
        </div>
        <div className="flex items-center justify-end gap-2 px-5 py-3 border-t border-slate-100 bg-slate-50 rounded-b-2xl">
          <button onClick={onClose} className="btn btn-secondary text-xs h-8">Cancel</button>
          <button
            disabled={saving || !form.name.trim()}
            onClick={() => onSave({ ...form, parentId: form.parentId || undefined, headUserId: form.headUserId || undefined })}
            className="btn btn-primary text-xs h-8 gap-1"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle className="w-3.5 h-3.5" />}
            {editing ? 'Save Changes' : 'Create Department'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Page ──────────────────────────────────────────────────────

export default function DepartmentsPage() {
  const { setBreadcrumbs } = useUIStore();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing]       = useState<Department | null>(null);
  const [formError, setFormError]   = useState<string | null>(null);

  useEffect(() => {
    setBreadcrumbs([
      { label: 'IAM',          href: '/admin/iam' },
      { label: 'Departments',  href: '/admin/departments' },
    ]);
  }, [setBreadcrumbs]);

  const { data: departments = [], isLoading } = useDepartments();
  const createDept = useCreateDepartment();
  const updateDept = useUpdateDepartment();
  const deleteDept = useDeleteDepartment();

  const tree = buildTree(departments);

  function openCreate() { setEditing(null); setFormError(null); setDialogOpen(true); }
  function openEdit(d: Department) { setEditing(d); setFormError(null); setDialogOpen(true); }

  async function handleSave(data: any) {
    setFormError(null);
    try {
      if (editing) {
        await updateDept.mutateAsync({ id: editing.id, ...data });
      } else {
        await createDept.mutateAsync(data);
      }
      setDialogOpen(false);
    } catch (err: any) {
      setFormError(err?.response?.data?.message ?? err.message ?? 'Failed to save');
    }
  }

  async function handleDelete(id: string) {
    try {
      await deleteDept.mutateAsync(id);
    } catch (err: any) {
      alert(err?.response?.data?.message ?? err.message ?? 'Failed to delete');
    }
  }

  return (
    <div className="max-w-[1200px] space-y-5">
      <div className="flex items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-sm text-slate-500 mb-1">
            <Link href="/admin/iam" className="hover:text-indigo-600">IAM</Link>
            <ChevronRight className="w-3 h-3" />
            <span>Departments</span>
          </div>
          <h1 className="heading-1">Departments</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            {isLoading ? '…' : `${departments.length} departments`} in organizational hierarchy
          </p>
        </div>
        <button onClick={openCreate} className="btn btn-primary gap-2 text-sm">
          <Plus className="w-4 h-4" />
          New Department
        </button>
      </div>

      <div className="card overflow-hidden">
        {isLoading ? (
          <div className="p-8 text-center text-slate-400">Loading departments…</div>
        ) : departments.length === 0 ? (
          <div className="p-12 text-center">
            <Building2 className="w-10 h-10 text-slate-300 mx-auto mb-3" />
            <p className="text-slate-500 font-medium">No departments yet</p>
            <p className="text-sm text-slate-400 mt-1">Create departments to organize users into a hierarchy</p>
            <button onClick={openCreate} className="btn btn-primary gap-2 text-sm mt-4">
              <Plus className="w-4 h-4" /> Create first department
            </button>
          </div>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Description</th>
                <th>Head</th>
                <th>Members</th>
                <th className="w-20"></th>
              </tr>
            </thead>
            <tbody>
              {tree.map((dept) => (
                <DeptRow
                  key={dept.id}
                  dept={dept}
                  level={0}
                  onEdit={openEdit}
                  onDelete={handleDelete}
                  deleting={deleteDept.isPending}
                />
              ))}
            </tbody>
          </table>
        )}
      </div>

      <DeptDialog
        open={dialogOpen}
        editing={editing}
        departments={departments}
        onClose={() => setDialogOpen(false)}
        onSave={handleSave}
        saving={createDept.isPending || updateDept.isPending}
        error={formError}
      />
    </div>
  );
}
