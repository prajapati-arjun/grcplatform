'use client';

/**
 * Administration → Workflows.
 *
 * Real CRUD surface backed by `apps/api/src/modules/workflows`. The
 * page lets a tenant admin (or compliance manager) author trigger →
 * step automations, list them, edit them, and fire a manual test run.
 *
 * Step authoring is intentionally JSON-first for v10 — the visual
 * builder ships in a follow-up. The textarea takes a JSON array of
 * `{id, type, label?, config}` objects (validated client + server
 * side); the trigger picker pulls its options from
 * `GET /workflows/triggers` so the catalog is server-driven.
 */

import { useEffect, useMemo, useState } from 'react';
import {
  Plus,
  Search,
  Workflow as WorkflowIcon,
  Play,
  Edit3,
  Trash2,
  X,
  Loader2,
  AlertCircle,
  CheckCircle2,
  Clock,
  Power,
} from 'lucide-react';
import { cn, formatDate, formatRelativeTime } from '@/lib/utils';
import { useUIStore } from '@/stores/ui-store';
import {
  useWorkflows,
  useWorkflowTriggers,
  useCreateWorkflow,
  useUpdateWorkflow,
  useDeleteWorkflow,
  useRunWorkflow,
  type Workflow,
  type WorkflowStep,
} from '@/hooks/api';

// ── Types ────────────────────────────────────────────────────

type FormState = {
  id: string | null;
  name: string;
  description: string;
  trigger: string;
  stepsJson: string;
  isActive: boolean;
};

const EMPTY_FORM: FormState = {
  id: null,
  name: '',
  description: '',
  trigger: 'manual',
  stepsJson: JSON.stringify(
    [
      {
        id: 'step-1',
        type: 'notification',
        label: 'Notify GRC manager',
        config: {
          channel: 'email',
          recipients: ['grc@example.com'],
        },
      },
    ],
    null,
    2,
  ),
  isActive: true,
};

// ── Page ─────────────────────────────────────────────────────

export default function WorkflowsPage() {
  const { setBreadcrumbs } = useUIStore();
  useEffect(() => {
    setBreadcrumbs([
      { label: 'Admin', href: '/admin' },
      { label: 'Workflows', href: '/admin/workflows' },
    ]);
  }, [setBreadcrumbs]);

  const [search, setSearch] = useState('');
  const [triggerFilter, setTriggerFilter] = useState<string>('');
  const [activeOnly, setActiveOnly] = useState(false);

  const queryParams = useMemo(
    () => ({
      page: 1,
      limit: 100,
      ...(search ? { search } : {}),
      ...(triggerFilter ? { trigger: triggerFilter } : {}),
      ...(activeOnly ? { isActive: true } : {}),
    }),
    [search, triggerFilter, activeOnly],
  );

  const { data, isLoading, error, refetch } = useWorkflows(queryParams);
  const { data: triggers } = useWorkflowTriggers();
  const createMut = useCreateWorkflow();
  const updateMut = useUpdateWorkflow();
  const deleteMut = useDeleteWorkflow();
  const runMut = useRunWorkflow();

  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [lastRun, setLastRun] = useState<{ workflowId: string; status: string; executionId: string } | null>(null);

  const workflows = data?.data ?? [];

  function openCreate() {
    setForm(EMPTY_FORM);
    setFormError(null);
    setFormOpen(true);
  }

  function openEdit(wf: Workflow) {
    setForm({
      id: wf.id,
      name: wf.name,
      description: wf.description ?? '',
      trigger: wf.trigger,
      stepsJson: JSON.stringify(wf.steps, null, 2),
      isActive: wf.isActive,
    });
    setFormError(null);
    setFormOpen(true);
  }

  async function submit() {
    setFormError(null);

    if (!form.name.trim()) {
      setFormError('Name is required');
      return;
    }
    if (!form.trigger) {
      setFormError('Trigger is required');
      return;
    }

    let steps: WorkflowStep[];
    try {
      const parsed = JSON.parse(form.stepsJson);
      if (!Array.isArray(parsed)) throw new Error('Steps must be a JSON array');
      steps = parsed;
    } catch (e) {
      setFormError(`Invalid steps JSON: ${(e as Error).message}`);
      return;
    }

    try {
      if (form.id) {
        await updateMut.mutateAsync({
          id: form.id,
          patch: {
            name: form.name.trim(),
            description: form.description.trim() || undefined,
            trigger: form.trigger,
            steps,
            isActive: form.isActive,
          },
        });
      } else {
        await createMut.mutateAsync({
          name: form.name.trim(),
          description: form.description.trim() || undefined,
          trigger: form.trigger,
          steps,
          isActive: form.isActive,
        });
      }
      setFormOpen(false);
    } catch (e) {
      const err = e as { response?: { data?: { message?: string | string[] } }; message?: string };
      const msg = err.response?.data?.message;
      setFormError(
        Array.isArray(msg)
          ? msg.join(', ')
          : msg ?? err.message ?? 'Save failed — check the API logs.',
      );
    }
  }

  async function toggleActive(wf: Workflow) {
    await updateMut.mutateAsync({
      id: wf.id,
      patch: { isActive: !wf.isActive },
    });
  }

  async function runWorkflow(wf: Workflow) {
    setLastRun(null);
    try {
      const result = await runMut.mutateAsync({ id: wf.id });
      setLastRun({
        workflowId: wf.id,
        status: result.status,
        executionId: result.executionId,
      });
    } catch (e) {
      const err = e as { response?: { data?: { message?: string } } };
      setLastRun({
        workflowId: wf.id,
        status: 'FAILED: ' + (err.response?.data?.message ?? 'unknown'),
        executionId: '',
      });
    }
  }

  async function confirmDelete() {
    if (!confirmDeleteId) return;
    await deleteMut.mutateAsync(confirmDeleteId);
    setConfirmDeleteId(null);
  }

  return (
    <div className="space-y-6 max-w-7xl">
      {/* Header */}
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Workflows</h1>
          <p className="text-sm text-slate-500 mt-1 max-w-2xl">
            Automate routine GRC actions — when a finding is created, when evidence expires,
            when an audit RFI is assigned. Pick a trigger, define the ordered steps, run it manually
            to verify, then enable.
          </p>
        </div>
        <button
          onClick={openCreate}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700 transition shadow-sm"
        >
          <Plus className="w-4 h-4" />
          Create Workflow
        </button>
      </div>

      {/* Filter bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-3 flex items-center gap-3 flex-wrap">
        <div className="relative flex-1 min-w-[240px]">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name or description"
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-100 focus:border-indigo-400"
          />
        </div>
        <select
          value={triggerFilter}
          onChange={(e) => setTriggerFilter(e.target.value)}
          className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-indigo-100 focus:border-indigo-400"
        >
          <option value="">All triggers</option>
          {triggers?.map((t) => (
            <option key={t.key} value={t.key}>
              {t.label}
            </option>
          ))}
        </select>
        <label className="flex items-center gap-2 text-sm text-slate-700 px-2">
          <input
            type="checkbox"
            checked={activeOnly}
            onChange={(e) => setActiveOnly(e.target.checked)}
            className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-200"
          />
          Active only
        </label>
      </div>

      {/* Last run banner */}
      {lastRun && (
        <div
          className={cn(
            'rounded-lg border px-4 py-3 flex items-start gap-3 text-sm',
            lastRun.status.startsWith('FAILED')
              ? 'bg-rose-50 border-rose-200 text-rose-900'
              : 'bg-indigo-50 border-indigo-200 text-indigo-900',
          )}
        >
          {lastRun.status.startsWith('FAILED') ? (
            <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
          ) : (
            <Clock className="w-4 h-4 mt-0.5 flex-shrink-0" />
          )}
          <div className="flex-1">
            <p className="font-medium">
              {lastRun.status.startsWith('FAILED') ? 'Run failed' : 'Workflow enqueued'}
            </p>
            <p className="text-xs mt-0.5 opacity-80">
              {lastRun.status.startsWith('FAILED')
                ? lastRun.status
                : `Execution ${lastRun.executionId} · ${lastRun.status}`}
            </p>
          </div>
          <button onClick={() => setLastRun(null)} className="text-current opacity-60 hover:opacity-100">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {isLoading ? (
          <div className="p-12 flex items-center justify-center text-slate-500">
            <Loader2 className="w-5 h-5 animate-spin mr-2" />
            Loading workflows…
          </div>
        ) : error ? (
          <div className="p-12 text-center">
            <AlertCircle className="w-8 h-8 mx-auto text-rose-400 mb-2" />
            <p className="text-sm text-slate-700">Couldn&apos;t load workflows</p>
            <button
              onClick={() => refetch()}
              className="mt-3 text-sm text-indigo-600 hover:text-indigo-700 font-medium"
            >
              Try again
            </button>
          </div>
        ) : workflows.length === 0 ? (
          <div className="p-12 text-center">
            <WorkflowIcon className="w-10 h-10 mx-auto text-slate-300 mb-3" />
            <p className="text-sm font-medium text-slate-700">No workflows yet</p>
            <p className="text-xs text-slate-500 mt-1">
              Create your first workflow to start automating recurring GRC tasks.
            </p>
            <button
              onClick={openCreate}
              className="mt-4 inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700"
            >
              <Plus className="w-4 h-4" /> Create workflow
            </button>
          </div>
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-slate-50 border-b border-slate-200">
              <tr className="text-left text-xs font-semibold uppercase tracking-wider text-slate-500">
                <th className="px-4 py-2.5">Workflow</th>
                <th className="px-4 py-2.5">Trigger</th>
                <th className="px-4 py-2.5">Steps</th>
                <th className="px-4 py-2.5">Runs</th>
                <th className="px-4 py-2.5">Last Run</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {workflows.map((wf) => (
                <tr key={wf.id} className="hover:bg-slate-50/60">
                  <td className="px-4 py-3">
                    <p className="font-medium text-slate-900">{wf.name}</p>
                    {wf.description && (
                      <p className="text-xs text-slate-500 mt-0.5 line-clamp-1">
                        {wf.description}
                      </p>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <code className="text-xs bg-slate-100 text-slate-700 px-1.5 py-0.5 rounded">
                      {wf.trigger}
                    </code>
                  </td>
                  <td className="px-4 py-3 text-slate-700">{wf.steps.length}</td>
                  <td className="px-4 py-3 text-slate-700">{wf.runCount}</td>
                  <td className="px-4 py-3 text-slate-700">
                    {wf.lastRunAt ? (
                      <span title={formatDate(wf.lastRunAt)}>
                        {formatRelativeTime(wf.lastRunAt)}
                      </span>
                    ) : (
                      <span className="text-slate-400">Never</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={cn(
                        'inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full',
                        wf.isActive
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : 'bg-slate-100 text-slate-600 border border-slate-200',
                      )}
                    >
                      {wf.isActive ? 'Active' : 'Disabled'}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-1">
                      <button
                        onClick={() => runWorkflow(wf)}
                        disabled={runMut.isPending || !wf.isActive}
                        title={wf.isActive ? 'Run now' : 'Enable the workflow first'}
                        className="p-1.5 rounded-md hover:bg-indigo-50 text-indigo-600 disabled:opacity-40"
                      >
                        <Play className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => toggleActive(wf)}
                        title={wf.isActive ? 'Disable' : 'Enable'}
                        className="p-1.5 rounded-md hover:bg-slate-100 text-slate-600"
                      >
                        <Power className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => openEdit(wf)}
                        title="Edit"
                        className="p-1.5 rounded-md hover:bg-slate-100 text-slate-600"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => setConfirmDeleteId(wf.id)}
                        title="Delete"
                        className="p-1.5 rounded-md hover:bg-rose-50 text-rose-600"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Create / Edit modal */}
      {formOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-start justify-center pt-16 px-4">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-2xl max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
              <h2 className="text-lg font-semibold text-slate-900">
                {form.id ? 'Edit workflow' : 'Create workflow'}
              </h2>
              <button
                onClick={() => setFormOpen(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="px-6 py-4 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Name <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={form.name}
                  onChange={(e) => setForm((s) => ({ ...s, name: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-100 focus:border-indigo-400"
                  placeholder="Notify GRC on critical findings"
                  maxLength={200}
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Description
                </label>
                <textarea
                  value={form.description}
                  onChange={(e) => setForm((s) => ({ ...s, description: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-100 focus:border-indigo-400 min-h-[60px]"
                  placeholder="Sends email + slack ping when a CRITICAL finding is created."
                  maxLength={2000}
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Trigger <span className="text-rose-500">*</span>
                </label>
                <select
                  value={form.trigger}
                  onChange={(e) => setForm((s) => ({ ...s, trigger: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-indigo-100 focus:border-indigo-400"
                >
                  {triggers?.map((t) => (
                    <option key={t.key} value={t.key}>
                      {t.label} ({t.key})
                    </option>
                  ))}
                </select>
                {triggers && (
                  <p className="text-xs text-slate-500 mt-1">
                    {triggers.find((t) => t.key === form.trigger)?.description}
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Steps (JSON array) <span className="text-rose-500">*</span>
                </label>
                <textarea
                  value={form.stepsJson}
                  onChange={(e) => setForm((s) => ({ ...s, stepsJson: e.target.value }))}
                  spellCheck={false}
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-100 focus:border-indigo-400 min-h-[200px]"
                />
                <p className="text-xs text-slate-500 mt-1">
                  Each step: {'{ id, type: "approval"|"notification"|"task"|"transition"|"wait"|"http_call", label?, config }'}
                </p>
              </div>

              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={form.isActive}
                  onChange={(e) => setForm((s) => ({ ...s, isActive: e.target.checked }))}
                  className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-200"
                />
                Enable immediately after save
              </label>

              {formError && (
                <div className="rounded-lg bg-rose-50 border border-rose-200 px-3 py-2 text-sm text-rose-800">
                  {formError}
                </div>
              )}
            </div>

            <div className="px-6 py-4 border-t border-slate-100 flex items-center justify-end gap-2">
              <button
                onClick={() => setFormOpen(false)}
                className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg"
              >
                Cancel
              </button>
              <button
                onClick={submit}
                disabled={createMut.isPending || updateMut.isPending}
                className="px-4 py-2 text-sm font-medium bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 disabled:opacity-60 inline-flex items-center gap-2"
              >
                {(createMut.isPending || updateMut.isPending) && (
                  <Loader2 className="w-4 h-4 animate-spin" />
                )}
                {form.id ? 'Save changes' : 'Create workflow'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete confirmation */}
      {confirmDeleteId && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center px-4">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-md p-6">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-rose-50 border border-rose-200 flex items-center justify-center flex-shrink-0">
                <Trash2 className="w-5 h-5 text-rose-600" />
              </div>
              <div className="flex-1">
                <h3 className="text-base font-semibold text-slate-900">Delete workflow?</h3>
                <p className="text-sm text-slate-600 mt-1">
                  The workflow will be soft-deleted and stop firing on its trigger. Run history is retained.
                </p>
              </div>
            </div>
            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                onClick={() => setConfirmDeleteId(null)}
                className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg"
              >
                Cancel
              </button>
              <button
                onClick={confirmDelete}
                disabled={deleteMut.isPending}
                className="px-4 py-2 text-sm font-medium bg-rose-600 text-white rounded-lg hover:bg-rose-700 disabled:opacity-60 inline-flex items-center gap-2"
              >
                {deleteMut.isPending && <Loader2 className="w-4 h-4 animate-spin" />}
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
