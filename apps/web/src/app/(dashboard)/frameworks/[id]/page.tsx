'use client';

import { useState, useCallback, useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';

function useLockBodyScroll() {
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, []);
}

function Modal({ children }: { children: React.ReactNode }) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => { setMounted(true); }, []);
  if (!mounted) return null;
  return createPortal(children, document.body);
}
import { useParams } from 'next/navigation';
import Link from 'next/link';
import {
  ArrowLeft,
  Plus,
  ChevronDown,
  ChevronRight,
  MoreHorizontal,
  Search,
  Calendar,
  Download,
  ChevronUp,
  X,
  Edit2,
  Trash2,
  EyeOff,
} from 'lucide-react';
import { cn, formatDate } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import {
  useFrameworkDetail,
  useRequirementsGrouped,
  useFrameworkAudits,
  useAddRequirement,
  useUpdateRequirement,
  useDeleteRequirement,
  useSetRequirementScope,
  useAddAudit,
  useManageEntities,
  useArchiveFramework,
  useRestoreFramework,
  useDuplicateFramework,
  type RequirementGroup,
  type FrameworkRequirementItem,
  type FrameworkAudit,
} from '@/hooks/api';
import { api } from '@/lib/api-client';

// ── Add/Edit Requirement Modal ─────────────────────────────────

interface ParentOption {
  id: string;
  code: string;
  title: string;
  depth: number;
}

interface ReqModalProps {
  frameworkId: string;
  existing?: FrameworkRequirementItem | null;
  parentOptions: ParentOption[];
  defaultParentCode?: string;
  defaultCategory?: string;
  onClose: () => void;
}

function RequirementModal({ frameworkId, existing, parentOptions, defaultParentCode, defaultCategory, onClose }: ReqModalProps) {
  useLockBodyScroll();
  const isEdit = !!existing;
  const [title, setTitle] = useState(existing?.title ?? '');
  const [category, setCategory] = useState(existing?.domain ?? defaultCategory ?? '');
  const [code, setCode] = useState(existing?.code ?? '');
  const [description, setDescription] = useState(existing?.description ?? '');

  const initialParentCode = existing?.parentId
    ? (parentOptions.find((o) => o.id === existing.parentId)?.code ?? '')
    : (defaultParentCode ?? '');
  const [parentCode, setParentCode] = useState(initialParentCode);

  const addReq = useAddRequirement(frameworkId);
  const updateReq = useUpdateRequirement(frameworkId);

  const handleSave = async () => {
    if (!title.trim() || !category.trim() || !code.trim()) return;
    if (isEdit && existing) {
      await updateReq.mutateAsync({ reqId: existing.id, title, category, code, description, parentCode });
    } else {
      await addReq.mutateAsync({ title, category, code, description, parentCode: parentCode || undefined });
    }
    onClose();
  };

  const isPending = addReq.isPending || updateReq.isPending;

  return (
    <Modal>
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md max-h-[90vh] flex flex-col">
        {/* Header — always visible */}
        <div className="flex items-center justify-between px-6 pt-5 pb-4 border-b border-slate-100 flex-shrink-0">
          <div>
            <h2 className="text-base font-semibold text-slate-800">
              {isEdit
                ? 'Edit Requirement'
                : defaultParentCode
                  ? 'Add Sub-Requirement'
                  : 'Add Requirement'}
            </h2>
            {!isEdit && (
              <p className="text-xs text-slate-500 mt-0.5">
                Fill in the fields below to add a requirement.
              </p>
            )}
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600 ml-4">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable body */}
        <div className="overflow-y-auto flex-1 px-6 py-4 space-y-4">
          <div>
            <label className="text-xs font-medium text-slate-700 mb-1 block">
              Requirement Name <span className="text-red-500">*</span>
            </label>
            <textarea
              value={title}
              onChange={(e) => setTitle(e.target.value.slice(0, 500))}
              placeholder="Requirement Name"
              rows={2}
              className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400 resize-none"
            />
            <p className="text-right text-[10px] text-slate-400">{title.length}/500</p>
          </div>

          <div>
            <label className="text-xs font-medium text-slate-700 mb-1 block">
              Requirement Category <span className="text-red-500">*</span>
            </label>
            <input
              value={category}
              onChange={(e) => setCategory(e.target.value.slice(0, 200))}
              placeholder="Requirement Category"
              className={cn(
                'w-full border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400',
                !category && addReq.isError ? 'border-red-400' : 'border-slate-200',
              )}
            />
            {!category && addReq.isError && (
              <p className="text-[10px] text-red-500 mt-0.5">Requirement Category is required.</p>
            )}
            <p className="text-right text-[10px] text-slate-400">{category.length}/200</p>
          </div>

          <div>
            <label className="text-xs font-medium text-slate-700 mb-1 block">
              Requirement Code <span className="text-red-500">*</span>
            </label>
            <input
              value={code}
              onChange={(e) => setCode(e.target.value.slice(0, 20))}
              placeholder="Requirement Code"
              className={cn(
                'w-full border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400',
                !code && addReq.isError ? 'border-red-400' : 'border-slate-200',
              )}
            />
            {!code && addReq.isError && (
              <p className="text-[10px] text-red-500 mt-0.5">Requirement Code is required.</p>
            )}
            <p className="text-right text-[10px] text-slate-400">{code.length}/20</p>
          </div>

          <div>
            <label className="text-xs font-medium text-slate-700 mb-1 block">
              Parent Requirement
            </label>
            <select
              value={parentCode}
              onChange={(e) => setParentCode(e.target.value)}
              className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400"
            >
              <option value="">None (top-level)</option>
              {parentOptions.map((o) => (
                <option key={o.id} value={o.code}>
                  {`${'— '.repeat(o.depth)}${o.code} - ${o.title}`}
                </option>
              ))}
            </select>
            <p className="text-[10px] text-slate-400 mt-0.5">
              Nest this under another requirement to make it a sub-requirement.
            </p>
          </div>

          <div>
            <label className="text-xs font-medium text-slate-700 mb-1 block">Description</label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value.slice(0, 10000))}
              placeholder="Type here"
              rows={4}
              className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400 resize-none"
            />
            <p className="text-right text-[10px] text-slate-400">{description.length}/10,000</p>
          </div>
        </div>

        {/* Footer — always visible */}
        <div className="flex gap-3 px-6 py-4 border-t border-slate-100 flex-shrink-0">
          <button
            onClick={onClose}
            className="flex-1 border border-slate-200 text-sm font-medium text-slate-600 py-2 rounded-lg hover:bg-slate-50 transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={handleSave}
            disabled={!title.trim() || !category.trim() || !code.trim() || isPending}
            className="flex-1 bg-indigo-600 text-white text-sm font-medium py-2 rounded-lg hover:bg-indigo-700 transition-colors disabled:opacity-50"
          >
            {isPending ? 'Saving…' : 'Save'}
          </button>
        </div>
      </div>
    </div>
    </Modal>
  );
}

// ── Add Audit Modal ────────────────────────────────────────────

function AddAuditModal({ frameworkId, frameworkName, entities, onClose }: {
  frameworkId: string;
  frameworkName: string;
  entities: string[];
  onClose: () => void;
}) {
  useLockBodyScroll();
  const [name, setName] = useState(`${frameworkName} Audit`);
  const [auditType, setAuditType] = useState<'internal' | 'external'>('internal');
  const [auditDate, setAuditDate] = useState('');
  const [observationStart, setObservationStart] = useState('');
  const [observationEnd, setObservationEnd] = useState('');

  const addAudit = useAddAudit(frameworkId);

  const handleSave = async () => {
    if (!auditDate) return;
    await addAudit.mutateAsync({
      name,
      auditType,
      auditDate,
      observationStart: observationStart || undefined,
      observationEnd: observationEnd || undefined,
      entities,
    });
    onClose();
  };

  return (
    <Modal>
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-6 pt-5 pb-4 border-b border-slate-100 flex-shrink-0">
          <h2 className="text-base font-semibold text-slate-800">Add Audit</h2>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable body */}
        <div className="overflow-y-auto flex-1 px-6 py-4 space-y-4">
          <div>
            <label className="text-xs font-medium text-slate-700 mb-1 block">
              Entities <span className="text-red-500">*</span>
            </label>
            <select className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20">
              {entities.map((e) => <option key={e}>{e}</option>)}
            </select>
          </div>

          <div>
            <label className="text-xs font-medium text-slate-700 mb-1 block">Framework</label>
            <input
              value={frameworkName}
              readOnly
              className="w-full border border-slate-100 bg-slate-50 rounded-lg px-3 py-2 text-sm text-slate-500"
            />
          </div>

          <div>
            <label className="text-xs font-medium text-slate-700 mb-1 block">
              Audit Name <span className="text-red-500">*</span>
            </label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value.slice(0, 100))}
              className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400"
            />
            <p className="text-right text-[10px] text-slate-400">{name.length}/100</p>
          </div>

          <div>
            <label className="text-xs font-medium text-slate-700 mb-1 block">
              Audit Type <span className="text-red-500">*</span>
            </label>
            <div className="grid grid-cols-2 gap-2">
              {(['internal', 'external'] as const).map((t) => (
                <label
                  key={t}
                  className={cn(
                    'flex items-center gap-2 border rounded-lg px-3 py-2 cursor-pointer transition-colors',
                    auditType === t ? 'border-indigo-400 bg-indigo-50' : 'border-slate-200 hover:bg-slate-50',
                  )}
                >
                  <input
                    type="radio"
                    name="auditType"
                    value={t}
                    checked={auditType === t}
                    onChange={() => setAuditType(t)}
                    className="accent-indigo-600"
                  />
                  <span className="text-sm text-slate-700 capitalize">{t}</span>
                </label>
              ))}
            </div>
          </div>

          <div>
            <label className="text-xs font-medium text-slate-700 mb-1 block">
              Audit Date <span className="text-red-500">*</span>
            </label>
            <input
              type="date"
              value={auditDate}
              onChange={(e) => setAuditDate(e.target.value)}
              className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400"
            />
          </div>

          <div>
            <label className="text-xs font-medium text-slate-700 mb-1 block">Observation Period</label>
            <p className="text-xs text-slate-400 mb-2">
              Define the time period for which you are being audited. Only evidence collected within these dates will be included in scope.
            </p>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[11px] text-slate-500 mb-0.5 block">Start Date</label>
                <input
                  type="date"
                  value={observationStart}
                  onChange={(e) => setObservationStart(e.target.value)}
                  className="w-full border border-slate-200 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400"
                />
              </div>
              <div>
                <label className="text-[11px] text-slate-500 mb-0.5 block">End Date</label>
                <input
                  type="date"
                  value={observationEnd}
                  onChange={(e) => setObservationEnd(e.target.value)}
                  className="w-full border border-slate-200 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex gap-3 px-6 py-4 border-t border-slate-100 flex-shrink-0">
          <button
            onClick={onClose}
            className="flex-1 border border-slate-200 text-sm font-medium text-slate-600 py-2 rounded-lg hover:bg-slate-50 transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={handleSave}
            disabled={!auditDate || addAudit.isPending}
            className="flex-1 bg-indigo-600 text-white text-sm font-medium py-2 rounded-lg hover:bg-indigo-700 transition-colors disabled:opacity-50"
          >
            {addAudit.isPending ? 'Saving…' : 'Save'}
          </button>
        </div>
      </div>
    </div>
    </Modal>
  );
}

// ── Manage Entities Modal ──────────────────────────────────────

function ManageEntitiesModal({ frameworkId, entities, onClose }: {
  frameworkId: string;
  entities: string[];
  onClose: () => void;
}) {
  useLockBodyScroll();
  const [selected, setSelected] = useState(entities[0] ?? 'Organization Wide');
  const manageEntities = useManageEntities(frameworkId);

  const handleSave = async () => {
    await manageEntities.mutateAsync([selected]);
    onClose();
  };

  return (
    <Modal>
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm">
        {/* Header */}
        <div className="flex items-center justify-between px-6 pt-5 pb-4 border-b border-slate-100">
          <div>
            <h2 className="text-base font-semibold text-slate-800">Manage Entities</h2>
            <p className="text-xs text-slate-500 mt-0.5">Link entities to your customized framework.</p>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600 ml-4">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="px-6 py-4">
          <label className="text-xs font-medium text-slate-700 mb-1 block">
            Entities <span className="text-red-500">*</span>
          </label>
          <select
            value={selected}
            onChange={(e) => setSelected(e.target.value)}
            className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
          >
            <option>Organization Wide</option>
          </select>
        </div>

        {/* Footer */}
        <div className="flex gap-3 px-6 py-4 border-t border-slate-100">
          <button
            onClick={onClose}
            className="flex-1 border border-slate-200 text-sm font-medium text-slate-600 py-2 rounded-lg hover:bg-slate-50 transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={handleSave}
            disabled={manageEntities.isPending}
            className="flex-1 bg-indigo-600 text-white text-sm font-medium py-2 rounded-lg hover:bg-indigo-700 transition-colors disabled:opacity-50"
          >
            {manageEntities.isPending ? 'Saving…' : 'Save'}
          </button>
        </div>
      </div>
    </div>
    </Modal>
  );
}

function controlChipClass(status?: string) {
  switch (status) {
    case 'ACTIVE':       return 'bg-green-50 text-green-700 border-green-200';
    case 'INACTIVE':     return 'bg-red-50 text-red-600 border-red-200';
    case 'DRAFT':        return 'bg-amber-50 text-amber-700 border-amber-200';
    case 'UNDER_REVIEW': return 'bg-blue-50 text-blue-700 border-blue-200';
    case 'RETIRED':      return 'bg-slate-100 text-slate-500 border-slate-200';
    default:             return 'bg-green-50 text-green-700 border-green-200';
  }
}

// ── Requirement Row ────────────────────────────────────────────

function RequirementRow({
  req,
  frameworkId,
  isCustom,
  depth,
  onEdit,
  onAddSub,
}: {
  req: FrameworkRequirementItem;
  frameworkId: string;
  isCustom: boolean;
  depth: number;
  onEdit: (req: FrameworkRequirementItem) => void;
  onAddSub: (parent: FrameworkRequirementItem) => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuPos, setMenuPos] = useState({ top: 0, right: 0 });
  const [expanded, setExpanded] = useState(true);
  const menuBtnRef = useRef<HTMLButtonElement>(null);
  const deleteReq = useDeleteRequirement(frameworkId);
  const setScopeHook = useSetRequirementScope(frameworkId);

  const children = req.children ?? [];
  const hasChildren = children.length > 0;
  const displayControls = req.controls.slice(0, 5);
  const extraCount = req.mappingCount > 5 ? req.mappingCount - 5 : 0;

  const openMenu = () => {
    if (menuBtnRef.current) {
      const rect = menuBtnRef.current.getBoundingClientRect();
      const dropdownHeight = 160;
      const spaceBelow = window.innerHeight - rect.bottom;
      const top = spaceBelow < dropdownHeight
        ? rect.top - dropdownHeight - 4
        : rect.bottom + 4;
      setMenuPos({ top, right: window.innerWidth - rect.right });
    }
    setMenuOpen(true);
  };

  const handleDelete = async () => {
    const message = hasChildren
      ? 'Delete this requirement and all of its sub-requirements?'
      : 'Delete this requirement?';
    if (!confirm(message)) return;
    await deleteReq.mutateAsync(req.id);
    setMenuOpen(false);
  };

  const handleToggleScope = async () => {
    await setScopeHook.mutateAsync({ reqId: req.id, isInScope: !req.isInScope });
    setMenuOpen(false);
  };

  return (
    <>
      <div className="px-4 py-3 border-b border-slate-50 last:border-0 hover:bg-slate-50/50 group">
        <div className="flex items-start justify-between gap-3" style={{ paddingLeft: depth * 18 }}>
          <div className="flex items-start gap-1.5 flex-1 min-w-0">
            {hasChildren ? (
              <button
                onClick={() => setExpanded((v) => !v)}
                className="mt-0.5 p-0.5 rounded hover:bg-slate-200 text-slate-400 flex-shrink-0"
                title={expanded ? 'Collapse' : 'Expand'}
              >
                {expanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
              </button>
            ) : (
              <span className="w-4 flex-shrink-0" />
            )}
            <button
              className="flex-1 min-w-0 text-left"
              onClick={() => onEdit(req)}
            >
              <p className="text-sm text-slate-700 leading-snug truncate" title={req.title}>
                <span className="font-medium text-slate-800">{req.code}</span>
                {' - '}
                {req.title}
                {hasChildren && (
                  <span className="ml-1.5 text-[10px] font-medium text-slate-400">
                    ({children.length})
                  </span>
                )}
              </p>
              {displayControls.length > 0 && (
                <div className="flex flex-wrap gap-1 mt-1.5">
                  {displayControls.map((c) => (
                    <span
                      key={c.id}
                      className={cn('text-[10px] font-medium px-1.5 py-0.5 rounded border', controlChipClass(c.status))}
                    >
                      {c.code}
                    </span>
                  ))}
                  {extraCount > 0 && (
                    <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-slate-100 text-slate-500">
                      +{extraCount}
                    </span>
                  )}
                </div>
              )}
            </button>
          </div>

          <div className="flex items-center gap-2 flex-shrink-0">
            <span
              className={cn(
                'text-[10px] font-semibold px-2 py-0.5 rounded',
                req.isInScope
                  ? 'text-green-700 bg-green-50'
                  : 'text-slate-500 bg-slate-100',
              )}
            >
              {req.isInScope ? 'In Scope' : 'Out of Scope'}
            </span>

            <button
              ref={menuBtnRef}
              onClick={openMenu}
              className="p-1 rounded hover:bg-slate-100 transition-colors text-slate-400"
            >
              <MoreHorizontal className="w-4 h-4" />
            </button>

            {menuOpen && createPortal(
              <>
                <div className="fixed inset-0 z-40" onClick={() => setMenuOpen(false)} />
                <div
                  className="fixed z-50 bg-white border border-slate-200 rounded-xl shadow-xl py-1 w-52"
                  style={{ top: menuPos.top, right: menuPos.right }}
                >
                  <button
                    className="flex items-center gap-2.5 w-full px-3 py-2 text-sm text-slate-700 hover:bg-slate-50 transition-colors"
                    onClick={() => { onEdit(req); setMenuOpen(false); }}
                  >
                    <Edit2 className="w-3.5 h-3.5 text-slate-400" />
                    Edit Requirement
                  </button>
                  {isCustom && (
                    <button
                      className="flex items-center gap-2.5 w-full px-3 py-2 text-sm text-slate-700 hover:bg-slate-50 transition-colors"
                      onClick={() => { onAddSub(req); setMenuOpen(false); }}
                    >
                      <Plus className="w-3.5 h-3.5 text-slate-400" />
                      Add Sub-Requirement
                    </button>
                  )}
                  <button
                    className="flex items-center gap-2.5 w-full px-3 py-2 text-sm text-slate-700 hover:bg-slate-50 transition-colors"
                    onClick={handleToggleScope}
                  >
                    <EyeOff className="w-3.5 h-3.5 text-slate-400" />
                    {req.isInScope ? 'Mark Out Of Scope' : 'Mark In Scope'}
                  </button>
                  <div className="my-1 border-t border-slate-100" />
                  <button
                    className="flex items-center gap-2.5 w-full px-3 py-2 text-sm text-red-600 hover:bg-red-50 transition-colors"
                    onClick={handleDelete}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete Requirement
                  </button>
                </div>
              </>,
              document.body
            )}
          </div>
        </div>
      </div>

      {hasChildren && expanded &&
        children.map((child) => (
          <RequirementRow
            key={child.id}
            req={child}
            frameworkId={frameworkId}
            isCustom={isCustom}
            depth={depth + 1}
            onEdit={onEdit}
            onAddSub={onAddSub}
          />
        ))}
    </>
  );
}

// ── Requirement Category Section ───────────────────────────────

function CategorySection({
  group,
  frameworkId,
  isCustom,
  onEdit,
  onAddSub,
}: {
  group: RequirementGroup;
  frameworkId: string;
  isCustom: boolean;
  onEdit: (req: FrameworkRequirementItem) => void;
  onAddSub: (parent: FrameworkRequirementItem) => void;
}) {
  const [open, setOpen] = useState(true);

  return (
    <div className="mb-1">
      <button
        className="flex items-center gap-2 w-full py-3 px-4 hover:bg-slate-50 transition-colors"
        onClick={() => setOpen((v) => !v)}
      >
        {open ? (
          <ChevronDown className="w-4 h-4 text-slate-400 flex-shrink-0" />
        ) : (
          <ChevronRight className="w-4 h-4 text-slate-400 flex-shrink-0" />
        )}
        <span className="text-sm font-semibold text-slate-700">{group.domain}</span>
        <span className="text-xs font-medium bg-slate-800 text-white rounded-full px-1.5 py-0.5 ml-1">
          {group.count}
        </span>
      </button>

      {open && (
        <div className="ml-6 border-l border-slate-100">
          {group.requirements.map((req) => (
            <RequirementRow
              key={req.id}
              req={req}
              frameworkId={frameworkId}
              isCustom={isCustom}
              depth={0}
              onEdit={onEdit}
              onAddSub={onAddSub}
            />
          ))}
        </div>
      )}
    </div>
  );
}

// ── Audit Logs Tab ─────────────────────────────────────────────

function AuditLogsView({ frameworkId }: { frameworkId: string }) {
  const { data: audits = [], isLoading } = useFrameworkAudits(frameworkId);

  if (isLoading) {
    return (
      <div className="p-8 text-center">
        <div className="w-5 h-5 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin mx-auto" />
      </div>
    );
  }

  if (audits.length === 0) {
    return (
      <div className="p-12 text-center">
        <Calendar className="w-8 h-8 text-slate-200 mx-auto mb-2" />
        <p className="text-sm text-slate-400">No audits scheduled yet</p>
      </div>
    );
  }

  return (
    <div className="divide-y divide-slate-100">
      {audits.map((audit: FrameworkAudit) => (
        <div key={audit.id} className="px-5 py-4">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-sm font-semibold text-slate-800">{audit.name}</p>
              <div className="flex items-center gap-3 mt-1 text-xs text-slate-500">
                <span className={cn(
                  'px-2 py-0.5 rounded-full font-medium capitalize',
                  audit.auditType === 'external' ? 'bg-purple-50 text-purple-700' : 'bg-blue-50 text-blue-700',
                )}>
                  {audit.auditType}
                </span>
                <span className="flex items-center gap-1">
                  <Calendar className="w-3 h-3" />
                  {formatDate(audit.auditDate)}
                </span>
                {audit.observationStart && audit.observationEnd && (
                  <span>
                    {formatDate(audit.observationStart)} → {formatDate(audit.observationEnd)}
                  </span>
                )}
              </div>
              {audit.entities?.length > 0 && (
                <div className="flex gap-1 mt-1.5">
                  {audit.entities.map((e) => (
                    <span key={e} className="text-[10px] bg-slate-100 text-slate-600 rounded px-1.5 py-0.5">
                      {e}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

// ── Tree helpers ───────────────────────────────────────────────

function flattenTree(
  nodes: FrameworkRequirementItem[],
  depth = 0,
): ParentOption[] {
  const out: ParentOption[] = [];
  for (const n of nodes) {
    out.push({ id: n.id, code: n.code, title: n.title, depth });
    if (n.children?.length) out.push(...flattenTree(n.children, depth + 1));
  }
  return out;
}

function collectDescendantIds(node: FrameworkRequirementItem): Set<string> {
  const ids = new Set<string>();
  const walk = (n: FrameworkRequirementItem) => {
    for (const c of n.children ?? []) {
      ids.add(c.id);
      walk(c);
    }
  };
  walk(node);
  return ids;
}

// ── Main Page ─────────────────────────────────────────────────

export default function FrameworkDetailPage() {
  const params = useParams();
  const frameworkId = params.id as string;

  const [activeTab, setActiveTab] = useState<'requirements' | 'audits'>('requirements');
  const [search, setSearch] = useState('');
  const [scope, setScope] = useState('');
  const [addReqOpen, setAddReqOpen] = useState(false);
  const [editReq, setEditReq] = useState<FrameworkRequirementItem | null>(null);
  const [addSubParent, setAddSubParent] = useState<FrameworkRequirementItem | null>(null);
  const [auditModalOpen, setAuditModalOpen] = useState(false);
  const [entitiesModalOpen, setEntitiesModalOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [addReqMenuOpen, setAddReqMenuOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportingReport, setExportingReport] = useState(false);

  const { data: detail, isLoading: detailLoading } = useFrameworkDetail(frameworkId);
  const { data: groups = [], isLoading: reqsLoading } = useRequirementsGrouped(
    frameworkId, search, scope,
  );

  const archiveFramework = useArchiveFramework(frameworkId);
  const restoreFramework = useRestoreFramework(frameworkId);
  const duplicateFramework = useDuplicateFramework();

  const totalReqs = groups.reduce((sum, g) => sum + g.count, 0);

  // Flat list of every requirement (all nesting levels) for parent pickers.
  const allReqOptions = useMemo(
    () => flattenTree(groups.flatMap((g) => g.requirements)),
    [groups],
  );

  // When editing, a requirement can't be re-parented under itself or a descendant.
  const editParentOptions = useMemo(() => {
    if (!editReq) return allReqOptions;
    const descendants = collectDescendantIds(editReq);
    return allReqOptions.filter((o) => o.id !== editReq.id && !descendants.has(o.id));
  }, [editReq, allReqOptions]);

  const handleEditReq = useCallback((req: FrameworkRequirementItem) => {
    setEditReq(req);
  }, []);

  const handleAddSub = useCallback((parent: FrameworkRequirementItem) => {
    setAddSubParent(parent);
  }, []);

  const handleExportCsv = async () => {
    setExporting(true);
    setAddReqMenuOpen(false);
    try {
      const { data } = await api.get<any>(`/frameworks/${frameworkId}/requirements/export`);
      const csv = typeof data === 'string' ? data : JSON.stringify(data);
      const blob = new Blob([csv], { type: 'text/csv' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `requirements-${frameworkId}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      // silently fail — user can retry
    } finally {
      setExporting(false);
    }
  };

  const handleExportComplianceReport = async () => {
    setExportingReport(true);
    setAddReqMenuOpen(false);
    try {
      const { data } = await api.get<any>(`/frameworks/${frameworkId}/compliance-report`);
      const csv = typeof data === 'string' ? data : JSON.stringify(data);
      const blob = new Blob([csv], { type: 'text/csv' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `compliance-report-${frameworkId}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      // silently fail — user can retry
    } finally {
      setExportingReport(false);
    }
  };

  const handleArchive = async () => {
    if (!confirm('Archive this framework? It will be hidden from active views.')) return;
    setMoreMenuOpen(false);
    await archiveFramework.mutateAsync();
  };

  const handleRestore = async () => {
    setMoreMenuOpen(false);
    await restoreFramework.mutateAsync();
  };

  const handleDuplicate = async () => {
    setMoreMenuOpen(false);
    await duplicateFramework.mutateAsync({ frameworkId });
  };

  if (detailLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="w-6 h-6 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (!detail) {
    return (
      <div className="p-8 text-center text-slate-400">
        Framework not found.{' '}
        <Link href="/frameworks" className="text-indigo-600 hover:underline">Go back</Link>
      </div>
    );
  }

  const isCustom = (detail as any).isCustom ?? false;
  const isArchived = (detail as any).isArchived ?? false;

  return (
    <div className="px-6 py-5 max-w-[1400px]">
      {/* Header */}
      <div className="flex items-start justify-between mb-4">
        <div className="flex items-center gap-3">
          <Link href="/frameworks" className="text-slate-400 hover:text-slate-600 transition-colors">
            <ArrowLeft className="w-5 h-5" />
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-bold text-slate-800">{detail.name}</h1>
              {isArchived && (
                <span className="text-[10px] font-semibold px-2 py-0.5 bg-amber-50 text-amber-600 border border-amber-200 rounded-md">
                  Archived
                </span>
              )}
            </div>
            {detail.entities?.length > 0 && (
              <span className="text-xs bg-slate-100 text-slate-600 rounded px-2 py-0.5 mt-1 inline-block">
                {detail.entities[0]}
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          {/* Add Audit */}
          <button
            onClick={() => setAuditModalOpen(true)}
            className="flex items-center gap-1.5 border border-slate-200 bg-white text-slate-700 text-sm font-medium px-3 py-1.5 rounded-lg hover:bg-slate-50 transition-colors"
          >
            <Calendar className="w-3.5 h-3.5 text-slate-500" />
            Add Audit
          </button>

          {/* Add Requirement ▾ split-dropdown */}
          {!isArchived && (
            <div className="relative flex">
              {isCustom && (
                <button
                  onClick={() => { setAddReqOpen(true); setAddReqMenuOpen(false); }}
                  className="flex items-center gap-1.5 bg-indigo-600 text-white text-sm font-semibold px-4 py-1.5 rounded-l-lg hover:bg-indigo-700 transition-colors border-r border-indigo-500"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Requirement
                </button>
              )}
              <button
                onClick={() => setAddReqMenuOpen((v) => !v)}
                className={cn(
                  'flex items-center gap-1 bg-indigo-600 text-white text-sm font-semibold px-2.5 py-1.5 hover:bg-indigo-700 transition-colors',
                  isCustom ? 'rounded-r-lg' : 'rounded-lg px-3 gap-1.5',
                )}
              >
                {!isCustom && <Download className="w-3.5 h-3.5" />}
                {!isCustom && 'Export'}
                <ChevronDown className="w-3.5 h-3.5" />
              </button>
              {addReqMenuOpen && (
                <>
                  <div className="fixed inset-0 z-10" onClick={() => setAddReqMenuOpen(false)} />
                  <div className="absolute right-0 top-9 z-20 bg-white border border-slate-200 rounded-lg shadow-lg py-1 w-60">
                    {isCustom && (
                      <>
                        <button
                          className="flex items-center gap-2 w-full px-3 py-2 text-sm text-slate-700 hover:bg-slate-50"
                          onClick={() => { setEntitiesModalOpen(true); setAddReqMenuOpen(false); }}
                        >
                          <Download className="w-3.5 h-3.5 text-slate-400" />
                          Manage Entities
                        </button>
                        <div className="my-1 border-t border-slate-100" />
                      </>
                    )}
                    <button
                      className="flex items-center gap-2 w-full px-3 py-2 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                      onClick={handleExportCsv}
                      disabled={exporting}
                    >
                      <Download className="w-3.5 h-3.5 text-slate-400" />
                      {exporting ? 'Exporting…' : 'Export Requirements (CSV)'}
                    </button>
                    <button
                      className="flex items-center gap-2 w-full px-3 py-2 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                      onClick={handleExportComplianceReport}
                      disabled={exportingReport}
                    >
                      <Download className="w-3.5 h-3.5 text-slate-400" />
                      {exportingReport ? 'Generating…' : 'Export Compliance Report'}
                    </button>
                  </div>
                </>
              )}
            </div>
          )}

          {/* Three-dot menu: Duplicate + Archive/Restore */}
          <div className="relative">
            <button
              className="p-1.5 border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors text-slate-500"
              onClick={() => setMoreMenuOpen((v) => !v)}
            >
              <MoreHorizontal className="w-4 h-4" />
            </button>
            {moreMenuOpen && (
              <>
                <div className="fixed inset-0 z-10" onClick={() => setMoreMenuOpen(false)} />
                <div className="absolute right-0 top-9 z-20 bg-white border border-slate-200 rounded-lg shadow-lg py-1 w-56">
                  <button
                    className="flex items-center gap-2 w-full px-3 py-2 text-sm text-slate-700 hover:bg-slate-50"
                    onClick={handleDuplicate}
                  >
                    <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                    Duplicate Framework
                  </button>
                  {isCustom && (
                    <>
                      <div className="my-1 border-t border-slate-100" />
                      {isArchived ? (
                        <button
                          className="flex items-center gap-2 w-full px-3 py-2 text-sm text-green-700 hover:bg-green-50"
                          onClick={handleRestore}
                        >
                          <ChevronUp className="w-3.5 h-3.5" />
                          Restore Framework
                        </button>
                      ) : (
                        <button
                          className="flex items-center gap-2 w-full px-3 py-2 text-sm text-amber-700 hover:bg-amber-50"
                          onClick={handleArchive}
                        >
                          <EyeOff className="w-3.5 h-3.5" />
                          Archive Framework
                        </button>
                      )}
                    </>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Next Audit */}
      {detail.nextAuditDate && (
        <p className="text-right text-xs text-slate-500 mb-3">
          Next Audit :{' '}
          <span className="text-indigo-600 font-medium">{formatDate(detail.nextAuditDate)}</span>
        </p>
      )}

      {/* Tabs */}
      <div className="flex gap-0 mb-5 border-b border-slate-200">
        {(['requirements', 'audits'] as const).map((tab) => (
          <button
            key={tab}
            className={cn(
              'px-4 py-2 text-sm font-medium capitalize border-b-2 -mb-px transition-colors',
              activeTab === tab
                ? 'border-slate-800 text-slate-800'
                : 'border-transparent text-slate-500 hover:text-slate-700',
            )}
            onClick={() => setActiveTab(tab)}
          >
            {tab === 'requirements' ? 'All Requirements' : 'Audit Logs'}
          </button>
        ))}
      </div>

      {activeTab === 'requirements' && (
        <>
          {/* Requirements header */}
          <div className="flex items-center justify-between mb-3 gap-3">
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-semibold text-slate-700">Total Requirements</h3>
              <span className="text-xs font-medium bg-slate-800 text-white rounded-full px-2 py-0.5">
                {totalReqs}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <div className="relative">
                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="by name, code, category, description"
                  className="pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg w-64 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400"
                />
              </div>
              <select
                value={scope}
                onChange={(e) => setScope(e.target.value)}
                className="border border-slate-200 rounded-lg px-3 py-1.5 text-xs text-slate-600 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              >
                <option value="">Scope</option>
                <option value="in_scope">In Scope</option>
                <option value="out_of_scope">Out of Scope</option>
              </select>
            </div>
          </div>

          {/* Requirements list */}
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            {reqsLoading ? (
              <div className="p-8 text-center">
                <div className="w-5 h-5 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin mx-auto" />
              </div>
            ) : groups.length === 0 ? (
              <div className="p-12 text-center text-slate-400 text-sm">
                No requirements found.
              </div>
            ) : (
              groups.map((group) => (
                <CategorySection
                  key={group.domain}
                  group={group}
                  frameworkId={frameworkId}
                  isCustom={isCustom}
                  onEdit={handleEditReq}
                  onAddSub={handleAddSub}
                />
              ))
            )}
          </div>
        </>
      )}

      {activeTab === 'audits' && <AuditLogsView frameworkId={frameworkId} />}

      {/* Modals */}
      {(addReqOpen) && (
        <RequirementModal
          frameworkId={frameworkId}
          parentOptions={allReqOptions}
          onClose={() => setAddReqOpen(false)}
        />
      )}
      {addSubParent && (
        <RequirementModal
          frameworkId={frameworkId}
          parentOptions={allReqOptions}
          defaultParentCode={addSubParent.code}
          defaultCategory={addSubParent.domain}
          onClose={() => setAddSubParent(null)}
        />
      )}
      {editReq && (
        <RequirementModal
          frameworkId={frameworkId}
          existing={editReq}
          parentOptions={editParentOptions}
          onClose={() => setEditReq(null)}
        />
      )}
      {auditModalOpen && (
        <AddAuditModal
          frameworkId={frameworkId}
          frameworkName={detail.name}
          entities={detail.entities}
          onClose={() => setAuditModalOpen(false)}
        />
      )}
      {entitiesModalOpen && (
        <ManageEntitiesModal
          frameworkId={frameworkId}
          entities={detail.entities}
          onClose={() => setEntitiesModalOpen(false)}
        />
      )}
    </div>
  );
}
