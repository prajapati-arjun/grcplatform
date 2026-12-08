'use client';

/**
 * Administration → Templates.
 *
 * Real CRUD surface backed by `apps/api/src/modules/templates`.
 * Templates are reusable content blocks — policy starters, evidence
 * request boilerplate, RFI bundles, vendor questionnaires, finding
 * response language. The model deliberately stores `content` as a
 * JSON column so the same row can hold markdown bodies (policies),
 * structured questionnaires, or templated emails.
 *
 * For v10 the editor is JSON-first — the rich-text body editor +
 * variable-substitution preview ships in a follow-up. The category
 * picker is server-driven (GET /templates/categories).
 */

import { useEffect, useMemo, useState } from 'react';
import {
  Plus,
  Search,
  FileStack,
  Edit3,
  Trash2,
  X,
  Loader2,
  AlertCircle,
} from 'lucide-react';
import { cn, formatDate, formatRelativeTime } from '@/lib/utils';
import { useUIStore } from '@/stores/ui-store';
import {
  useTemplates,
  useTemplateCategories,
  useCreateTemplate,
  useUpdateTemplate,
  useDeleteTemplate,
  type Template,
} from '@/hooks/api';

// ── Form ─────────────────────────────────────────────────────

type FormState = {
  id: string | null;
  name: string;
  category: string;
  description: string;
  contentJson: string;
  variables: string;
  tags: string;
  isActive: boolean;
};

const EMPTY_FORM: FormState = {
  id: null,
  name: '',
  category: 'policy',
  description: '',
  contentJson: JSON.stringify(
    {
      body: '# Policy Title\n\nReplace this with the body of the policy.',
    },
    null,
    2,
  ),
  variables: '',
  tags: '',
  isActive: true,
};

// ── Page ─────────────────────────────────────────────────────

export default function TemplatesPage() {
  const { setBreadcrumbs } = useUIStore();
  useEffect(() => {
    setBreadcrumbs([
      { label: 'Admin', href: '/admin' },
      { label: 'Templates', href: '/admin/templates' },
    ]);
  }, [setBreadcrumbs]);

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('');
  const [activeOnly, setActiveOnly] = useState(false);

  const queryParams = useMemo(
    () => ({
      page: 1,
      limit: 100,
      ...(search ? { search } : {}),
      ...(categoryFilter ? { category: categoryFilter } : {}),
      ...(activeOnly ? { isActive: true } : {}),
    }),
    [search, categoryFilter, activeOnly],
  );

  const { data, isLoading, error, refetch } = useTemplates(queryParams);
  const { data: categories } = useTemplateCategories();
  const createMut = useCreateTemplate();
  const updateMut = useUpdateTemplate();
  const deleteMut = useDeleteTemplate();

  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const templates = data?.data ?? [];

  function openCreate() {
    setForm(EMPTY_FORM);
    setFormError(null);
    setFormOpen(true);
  }

  function openEdit(t: Template) {
    setForm({
      id: t.id,
      name: t.name,
      category: t.category,
      description: t.description ?? '',
      contentJson: JSON.stringify(t.content, null, 2),
      variables: t.variables.join(', '),
      tags: t.tags.join(', '),
      isActive: t.isActive,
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
    if (!form.category) {
      setFormError('Category is required');
      return;
    }

    let content: Record<string, unknown>;
    try {
      const parsed = JSON.parse(form.contentJson);
      if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
        throw new Error('content must be a JSON object');
      }
      content = parsed as Record<string, unknown>;
    } catch (e) {
      setFormError(`Invalid content JSON: ${(e as Error).message}`);
      return;
    }

    const variables = form.variables
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const tags = form.tags
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    try {
      if (form.id) {
        await updateMut.mutateAsync({
          id: form.id,
          patch: {
            name: form.name.trim(),
            category: form.category,
            description: form.description.trim() || undefined,
            content,
            variables,
            tags,
            isActive: form.isActive,
          },
        });
      } else {
        await createMut.mutateAsync({
          name: form.name.trim(),
          category: form.category,
          description: form.description.trim() || undefined,
          content,
          variables,
          tags,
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
          <h1 className="text-2xl font-semibold text-slate-900">Templates</h1>
          <p className="text-sm text-slate-500 mt-1 max-w-2xl">
            Reusable starter content — policy bodies, evidence request blurbs, RFI bundles, vendor
            questionnaires. Author once, clone into every audit / framework / tenant that needs it.
          </p>
        </div>
        <button
          onClick={openCreate}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700 transition shadow-sm"
        >
          <Plus className="w-4 h-4" />
          Create Template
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
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-indigo-100 focus:border-indigo-400"
        >
          <option value="">All categories</option>
          {categories?.map((c) => (
            <option key={c.key} value={c.key}>
              {c.label}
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

      {/* Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {isLoading ? (
          <div className="p-12 flex items-center justify-center text-slate-500">
            <Loader2 className="w-5 h-5 animate-spin mr-2" />
            Loading templates…
          </div>
        ) : error ? (
          <div className="p-12 text-center">
            <AlertCircle className="w-8 h-8 mx-auto text-rose-400 mb-2" />
            <p className="text-sm text-slate-700">Couldn&apos;t load templates</p>
            <button
              onClick={() => refetch()}
              className="mt-3 text-sm text-indigo-600 hover:text-indigo-700 font-medium"
            >
              Try again
            </button>
          </div>
        ) : templates.length === 0 ? (
          <div className="p-12 text-center">
            <FileStack className="w-10 h-10 mx-auto text-slate-300 mb-3" />
            <p className="text-sm font-medium text-slate-700">No templates yet</p>
            <p className="text-xs text-slate-500 mt-1">
              Create your first template — a policy starter, an evidence request, an RFI bundle.
            </p>
            <button
              onClick={openCreate}
              className="mt-4 inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700"
            >
              <Plus className="w-4 h-4" /> Create template
            </button>
          </div>
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-slate-50 border-b border-slate-200">
              <tr className="text-left text-xs font-semibold uppercase tracking-wider text-slate-500">
                <th className="px-4 py-2.5">Template</th>
                <th className="px-4 py-2.5">Category</th>
                <th className="px-4 py-2.5">Tags</th>
                <th className="px-4 py-2.5">Usage</th>
                <th className="px-4 py-2.5">Updated</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {templates.map((t) => (
                <tr key={t.id} className="hover:bg-slate-50/60">
                  <td className="px-4 py-3">
                    <p className="font-medium text-slate-900">{t.name}</p>
                    {t.description && (
                      <p className="text-xs text-slate-500 mt-0.5 line-clamp-1">
                        {t.description}
                      </p>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <code className="text-xs bg-slate-100 text-slate-700 px-1.5 py-0.5 rounded">
                      {categories?.find((c) => c.key === t.category)?.label ?? t.category}
                    </code>
                  </td>
                  <td className="px-4 py-3">
                    {t.tags.length === 0 ? (
                      <span className="text-slate-400 text-xs">—</span>
                    ) : (
                      <div className="flex flex-wrap gap-1">
                        {t.tags.slice(0, 3).map((tag) => (
                          <span
                            key={tag}
                            className="inline-flex text-[10px] uppercase tracking-wide font-medium px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-100"
                          >
                            {tag}
                          </span>
                        ))}
                        {t.tags.length > 3 && (
                          <span className="text-xs text-slate-500">+{t.tags.length - 3}</span>
                        )}
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3 text-slate-700">{t.usageCount}</td>
                  <td className="px-4 py-3 text-slate-700">
                    <span title={formatDate(t.updatedAt)}>{formatRelativeTime(t.updatedAt)}</span>
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={cn(
                        'inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full',
                        t.isActive
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : 'bg-slate-100 text-slate-600 border border-slate-200',
                      )}
                    >
                      {t.isActive ? 'Active' : 'Disabled'}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-1">
                      <button
                        onClick={() => openEdit(t)}
                        title="Edit"
                        className="p-1.5 rounded-md hover:bg-slate-100 text-slate-600"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => setConfirmDeleteId(t.id)}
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
                {form.id ? 'Edit template' : 'Create template'}
              </h2>
              <button
                onClick={() => setFormOpen(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="px-6 py-4 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Name <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={form.name}
                    onChange={(e) => setForm((s) => ({ ...s, name: e.target.value }))}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-100 focus:border-indigo-400"
                    placeholder="Acceptable Use Policy v1"
                    maxLength={200}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Category <span className="text-rose-500">*</span>
                  </label>
                  <select
                    value={form.category}
                    onChange={(e) => setForm((s) => ({ ...s, category: e.target.value }))}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-indigo-100 focus:border-indigo-400"
                  >
                    {categories?.map((c) => (
                      <option key={c.key} value={c.key}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Description
                </label>
                <textarea
                  value={form.description}
                  onChange={(e) => setForm((s) => ({ ...s, description: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-100 focus:border-indigo-400 min-h-[60px]"
                  placeholder="Standard AUP starter for tenants on the SOC 2 track."
                  maxLength={2000}
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Content (JSON object) <span className="text-rose-500">*</span>
                </label>
                <textarea
                  value={form.contentJson}
                  onChange={(e) => setForm((s) => ({ ...s, contentJson: e.target.value }))}
                  spellCheck={false}
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-100 focus:border-indigo-400 min-h-[200px]"
                />
                {categories && (
                  <p className="text-xs text-slate-500 mt-1">
                    {categories.find((c) => c.key === form.category)?.description}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Variables (comma-separated)
                  </label>
                  <input
                    type="text"
                    value={form.variables}
                    onChange={(e) => setForm((s) => ({ ...s, variables: e.target.value }))}
                    placeholder="companyName, year"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-100 focus:border-indigo-400"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Tags (comma-separated)
                  </label>
                  <input
                    type="text"
                    value={form.tags}
                    onChange={(e) => setForm((s) => ({ ...s, tags: e.target.value }))}
                    placeholder="soc2, aup"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-100 focus:border-indigo-400"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={form.isActive}
                  onChange={(e) => setForm((s) => ({ ...s, isActive: e.target.checked }))}
                  className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-200"
                />
                Mark as active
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
                {form.id ? 'Save changes' : 'Create template'}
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
                <h3 className="text-base font-semibold text-slate-900">Delete template?</h3>
                <p className="text-sm text-slate-600 mt-1">
                  The template will be soft-deleted and removed from the picker. Existing copies
                  in audits, evidence requests, and policies are unaffected.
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
