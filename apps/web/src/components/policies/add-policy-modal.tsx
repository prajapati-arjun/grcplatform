'use client';

import { useState, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  X, Check, Upload, Share2, FileText,
  AlertCircle, ChevronRight, ChevronDown, Loader2,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { api } from '@/lib/api-client';

type WizardStep = 1 | 2 | 3 | 4 | 5;
type SetupType = 'upload' | 'link' | 'create';
type UploadMethod = 'computer' | 'integration';
type EditorMode = 'editor' | 'attachment';

interface UserItem { id: string; fullName: string; }
interface FrameworkItem { id: string; name: string; shortName: string; }
interface RequirementItem { id: string; code: string; title: string; }
interface ControlItem { id: string; code: string; title: string; }

const WIZARD_STEPS = [
  { id: 1 as WizardStep, title: 'Policy Setup' },
  { id: 2 as WizardStep, title: 'Document Setup (if applicable)' },
  { id: 3 as WizardStep, title: 'Policy Details' },
  { id: 4 as WizardStep, title: 'Link Requirements and Controls' },
  { id: 5 as WizardStep, title: 'Review' },
];

const PAGE_SIZE = 10;

// ── Helper components (outside modal to preserve identity) ──────

function PageBtn({ label, onClick, active, disabled }: {
  label: string; onClick: () => void; active?: boolean; disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        'w-6 h-6 rounded text-[10px] flex items-center justify-center transition-colors',
        active ? 'bg-slate-900 text-white' : 'text-slate-500 hover:bg-slate-100',
        disabled && 'opacity-30 cursor-not-allowed',
      )}
    >
      {label}
    </button>
  );
}

function ReviewRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="p-4">
      <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-1">{label}</p>
      {children}
    </div>
  );
}

export interface PolicySaveData {
  name: string;
  requirement: string;
  effortEstimate: string;
  assignee: string | null;
  department: string;
  frameworks: string[];
  recurrence: string;
  linkedRequirements: Array<{ id: string; code: string; title: string }>;
}

interface AddPolicyModalProps { open: boolean; onClose: () => void; onSave?: (data: PolicySaveData) => void; }

export function AddPolicyModal({ open, onClose, onSave }: AddPolicyModalProps) {
  const [step, setStep] = useState<WizardStep>(1);
  const [setupType, setSetupType] = useState<SetupType>('upload');
  const [uploadMethod, setUploadMethod] = useState<UploadMethod>('computer');
  const [uploadedFile, setUploadedFile] = useState<File | null>(null);
  const [editorMode, setEditorMode] = useState<EditorMode>('editor');
  const [note, setNote] = useState('');
  const [policyName, setPolicyName] = useState('');
  const [policyRequirement, setPolicyRequirement] = useState('');
  const [recurrence, setRecurrence] = useState('');
  const [department, setDepartment] = useState('');
  const [effortEstimate, setEffortEstimate] = useState('');
  // Step 3 inline field errors
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const fileInputRef = useRef<HTMLInputElement>(null);

  // ── Step 3 ── dynamic users/assignee ─────────────────────────
  const [users, setUsers] = useState<UserItem[]>([]);
  const [assigneeId, setAssigneeId] = useState('');

  // ── Step 4 ── frameworks ──────────────────────────────────────
  const [frameworks, setFrameworks] = useState<FrameworkItem[]>([]);
  const [frameworksLoading, setFrameworksLoading] = useState(false);
  const [activeFrameworkId, setActiveFrameworkId] = useState('');

  // ── Step 4 ── requirements ────────────────────────────────────
  const [requirements, setRequirements] = useState<RequirementItem[]>([]);
  const [reqTotal, setReqTotal] = useState(0);
  const [reqPage, setReqPage] = useState(1);
  const [reqLoading, setReqLoading] = useState(false);
  const [reqSearch, setReqSearch] = useState('');

  // ── Step 4 ── controls (lazy per requirement) ─────────────────
  const [expandedReq, setExpandedReq] = useState<string | null>(null);
  const [controlsCache, setControlsCache] = useState<Record<string, ControlItem[]>>({});
  const [controlsLoading, setControlsLoading] = useState<Record<string, boolean>>({});

  // ── Step 4 ── selections ──────────────────────────────────────
  const [linkedReqs, setLinkedReqs] = useState<Record<string, boolean>>({});
  const [checkedControls, setCheckedControls] = useState<Record<string, Record<string, boolean>>>({});
  const [showLinkedOnly, setShowLinkedOnly] = useState(false);

  // Track ALL requirements ever seen for accurate review list
  const [allSeenReqs, setAllSeenReqs] = useState<RequirementItem[]>([]);

  const linkedCount = Object.values(linkedReqs).filter(Boolean).length;

  // ── Fetch users when modal opens ──────────────────────────────
  useEffect(() => {
    if (!open) return;
    api.get<{ data: UserItem[] }>('/users?limit=100')
      .then((res) => setUsers(res.data.data ?? []))
      .catch(() => {});
  }, [open]);

  // ── Fetch adopted frameworks when step 4 is reached ──────────
  useEffect(() => {
    if (step !== 4) return;
    setFrameworksLoading(true);
    api.get<{ data: FrameworkItem[] }>('/frameworks/my?limit=50')
      .then((res) => {
        const fws = res.data.data ?? [];
        setFrameworks(fws);
        if (fws.length) setActiveFrameworkId((prev) => prev || fws[0].id);
      })
      .catch(() => setFrameworks([]))
      .finally(() => setFrameworksLoading(false));
  }, [step]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Fetch requirements when active framework changes ──────────
  const fetchRequirements = useCallback(async (fwId: string, page: number, search: string) => {
    if (!fwId) return;
    setReqLoading(true);
    try {
      const skip = (page - 1) * PAGE_SIZE;
      const q = search ? `&search=${encodeURIComponent(search)}` : '';
      const res = await api.get<{ data: RequirementItem[]; total: number }>(
        `/frameworks/${fwId}/requirements?limit=${PAGE_SIZE}&skip=${skip}${q}`,
      );
      const fetched = res.data.data ?? [];
      setRequirements(fetched);
      setReqTotal(res.data.total ?? 0);
      // Accumulate all seen requirements for the review step
      setAllSeenReqs((prev) => {
        const existingIds = new Set(prev.map((r) => r.id));
        const newOnes = fetched.filter((r) => !existingIds.has(r.id));
        return newOnes.length ? [...prev, ...newOnes] : prev;
      });
    } catch {
      setRequirements([]);
      setReqTotal(0);
    } finally {
      setReqLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!activeFrameworkId) return;
    setReqPage(1);
    setExpandedReq(null);
    fetchRequirements(activeFrameworkId, 1, reqSearch);
  }, [activeFrameworkId, fetchRequirements]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Expand requirement → lazy load controls ───────────────────
  const handleExpandReq = useCallback(async (reqId: string) => {
    setExpandedReq((prev) => (prev === reqId ? null : reqId));
    if (controlsCache[reqId] !== undefined) return;
    setControlsLoading((p) => ({ ...p, [reqId]: true }));
    try {
      const res = await api.get<{ data: ControlItem[] }>(`/controls?requirementId=${reqId}&limit=50`);
      setControlsCache((p) => ({ ...p, [reqId]: res.data.data ?? [] }));
    } catch {
      setControlsCache((p) => ({ ...p, [reqId]: [] }));
    } finally {
      setControlsLoading((p) => ({ ...p, [reqId]: false }));
    }
  }, [controlsCache]);

  const handlePageChange = (page: number) => {
    setReqPage(page);
    fetchRequirements(activeFrameworkId, page, reqSearch);
  };

  const handleSearch = (val: string) => {
    setReqSearch(val);
    setReqPage(1);
    fetchRequirements(activeFrameworkId, 1, val);
  };

  const toggleReq = (id: string) => setLinkedReqs((p) => ({ ...p, [id]: !p[id] }));
  const toggleControl = (reqId: string, ctrlId: string) =>
    setCheckedControls((p) => ({ ...p, [reqId]: { ...p[reqId], [ctrlId]: !p[reqId]?.[ctrlId] } }));

  if (!open) return null;

  // ── Step validation ───────────────────────────────────────────
  const validateStep3 = (): Record<string, string> => {
    const errors: Record<string, string> = {};
    if (!policyName.trim()) errors.policyName = 'Policy name is required.';
    if (!assigneeId) errors.assigneeId = 'Please select an assignee.';
    if (!recurrence) errors.recurrence = 'Please select a recurrence.';
    if (!department) errors.department = 'Please select a department.';
    return errors;
  };

  const canProceed = () => {
    if (step === 2 && setupType === 'upload' && !uploadedFile) return false;
    if (step === 3) return Object.keys(validateStep3()).length === 0;
    return true;
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) setUploadedFile(file);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    const file = e.dataTransfer.files[0];
    if (file) setUploadedFile(file);
  };

  const goNext = () => {
    if (step === 3) {
      const errors = validateStep3();
      setFieldErrors(errors);
      if (Object.keys(errors).length > 0) return;
    }
    if (canProceed()) setStep((s) => (s + 1) as WizardStep);
  };

  const goBack = () => { setFieldErrors({}); setStep((s) => (s - 1) as WizardStep); };

  const assigneeName = users.find((u) => u.id === assigneeId)?.fullName ?? '';
  const totalPages = Math.ceil(reqTotal / PAGE_SIZE);
  const displayedReqs = showLinkedOnly ? requirements.filter((r) => linkedReqs[r.id]) : requirements;

  // Collect all frameworks linked (all seen frameworks, not just the active one)

  const linkedReqObjects = allSeenReqs.filter((r) => linkedReqs[r.id]);
  const linkedFrameworkNames = Array.from(
    new Set(frameworks.map((fw) => fw.shortName || fw.name)),
  );

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={onClose}>
      <div
        className="bg-white rounded-xl shadow-2xl flex flex-col overflow-hidden w-full max-w-[700px]"
        style={{ height: 'min(580px, calc(100vh - 2rem))' }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* ── Header ─────────────────────────────────────────────── */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 flex-shrink-0">
          <h2 className="text-[15px] font-semibold text-slate-800">Add Policy</h2>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-600 transition-colors">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* ── Body ───────────────────────────────────────────────── */}
        <div className="flex flex-1 min-h-0">

          {/* Step sidebar */}
          <div className="w-52 flex-shrink-0 border-r border-slate-100 overflow-y-auto py-5 px-4">
            {WIZARD_STEPS.map((s, idx) => (
              <div key={s.id} className="flex gap-3">
                <div className="flex flex-col items-center">
                  <div className={cn(
                    'w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold flex-shrink-0',
                    s.id < step ? 'bg-emerald-500 text-white' :
                    s.id === step ? 'bg-slate-900 text-white' :
                    'bg-slate-100 text-slate-400 border border-slate-200',
                  )}>
                    {s.id < step ? <Check className="w-3.5 h-3.5" /> : s.id}
                  </div>
                  {idx < WIZARD_STEPS.length - 1 && (
                    <div className={cn('w-px my-1 flex-1', s.id < step ? 'bg-emerald-300' : 'bg-slate-200')} style={{ minHeight: 20 }} />
                  )}
                </div>
                <div className="pb-5 min-w-0">
                  <p className={cn('text-[10px] font-medium', s.id <= step ? 'text-slate-400' : 'text-slate-300')}>Step {s.id}</p>
                  <p className={cn('text-[12px] leading-snug mt-0.5', s.id === step ? 'text-slate-800 font-semibold' : s.id < step ? 'text-slate-500' : 'text-slate-400')}>
                    {s.title}
                  </p>
                </div>
              </div>
            ))}
          </div>

          {/* Step content */}
          <div className="flex-1 flex flex-col min-h-0 overflow-hidden">

            {step === 4 ? (
              /* ── Step 4: Link Requirements and Controls ── */
              <div className="flex flex-col flex-1 min-h-0">
                <div className="flex flex-1 min-h-0 overflow-hidden">

                  {/* Frameworks sidebar */}
                  <div className="w-36 flex-shrink-0 border-r border-slate-100 flex flex-col overflow-hidden">
                    <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest px-4 pt-4 pb-2 flex-shrink-0">FRAMEWORKS</p>
                    <div className="flex-1 overflow-y-auto">
                      {frameworksLoading ? (
                        <div className="flex justify-center pt-6"><Loader2 className="w-4 h-4 text-slate-300 animate-spin" /></div>
                      ) : frameworks.length === 0 ? (
                        <p className="text-[11px] text-slate-400 px-4 py-2">No frameworks adopted</p>
                      ) : (
                        frameworks.map((fw) => (
                          <button
                            key={fw.id}
                            type="button"
                            onClick={() => setActiveFrameworkId(fw.id)}
                            className={cn(
                              'w-full text-left px-4 py-2.5 text-[12px] font-semibold transition-colors',
                              activeFrameworkId === fw.id ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-50',
                            )}
                          >
                            {fw.shortName || fw.name}
                          </button>
                        ))
                      )}
                    </div>
                  </div>

                  {/* Requirements panel */}
                  <div className="flex-1 flex flex-col min-h-0 overflow-hidden p-4">
                    <div className="flex items-center gap-2 mb-3 flex-shrink-0">
                      <input
                        type="text"
                        value={reqSearch}
                        onChange={(e) => handleSearch(e.target.value)}
                        placeholder="Search by requirement or control code, name"
                        className="flex-1 min-w-0 border border-slate-200 rounded-lg px-3 py-1.5 text-[11px] text-slate-700 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-indigo-300"
                      />
                      <button
                        type="button"
                        onClick={() => setShowLinkedOnly((v) => !v)}
                        className="flex items-center gap-1.5 flex-shrink-0"
                      >
                        <span className="text-[11px] text-slate-500 whitespace-nowrap">Show {linkedCount} Linked</span>
                        <div className={cn('w-8 h-4 rounded-full relative flex-shrink-0 transition-colors', showLinkedOnly ? 'bg-indigo-500' : 'bg-slate-200')}>
                          <div className={cn('w-3 h-3 rounded-full bg-white absolute top-0.5 shadow-sm transition-all', showLinkedOnly ? 'left-4' : 'left-0.5')} />
                        </div>
                      </button>
                    </div>

                    <div className="flex items-start gap-2 bg-red-50 border border-red-100 rounded-lg p-2.5 mb-3 flex-shrink-0">
                      <AlertCircle className="w-3.5 h-3.5 text-red-500 flex-shrink-0 mt-0.5" />
                      <p className="text-[11px] text-red-600 leading-snug">
                        This policy doesn&apos;t have enough information for AI-based control mapping. Manually select the relevant controls.
                      </p>
                    </div>

                    <div className="flex-1 overflow-y-auto min-h-0 space-y-1 pr-1">
                      {reqLoading ? (
                        <div className="flex items-center justify-center h-full"><Loader2 className="w-5 h-5 text-slate-300 animate-spin" /></div>
                      ) : displayedReqs.length === 0 ? (
                        <div className="flex items-center justify-center h-full">
                          <p className="text-[12px] text-slate-400">
                            {frameworks.length === 0 ? 'No frameworks adopted yet.' : showLinkedOnly ? 'No linked requirements.' : 'No requirements found.'}
                          </p>
                        </div>
                      ) : (
                        displayedReqs.map((req) => {
                          const controls = controlsCache[req.id] ?? [];
                          const isExpanded = expandedReq === req.id;
                          const isLoadingCtrls = !!controlsLoading[req.id];
                          return (
                            <div key={req.id} className="border border-slate-100 rounded-lg overflow-hidden">
                              <button
                                type="button"
                                className="w-full flex items-center gap-2 px-3 py-2.5 hover:bg-slate-50 text-left"
                                onClick={() => handleExpandReq(req.id)}
                              >
                                <input
                                  type="checkbox"
                                  checked={!!linkedReqs[req.id]}
                                  onChange={() => toggleReq(req.id)}
                                  onClick={(e) => e.stopPropagation()}
                                  className="accent-indigo-600 flex-shrink-0"
                                />
                                <span className="text-[11px] text-slate-700 flex-1 min-w-0 line-clamp-2">
                                  {req.code} - {req.title}
                                </span>
                                {isLoadingCtrls
                                  ? <Loader2 className="w-3.5 h-3.5 text-slate-300 flex-shrink-0 animate-spin" />
                                  : isExpanded
                                  ? <ChevronDown className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
                                  : <ChevronRight className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
                                }
                              </button>
                              {isExpanded && (
                                <div className="px-8 pb-3 bg-slate-50 space-y-1">
                                  {controls.length === 0 ? (
                                    <p className="text-[11px] text-slate-400 py-1">No controls mapped to this requirement.</p>
                                  ) : (
                                    controls.map((ctrl) => (
                                      <label key={ctrl.id} className="flex items-center gap-2 py-0.5 cursor-pointer">
                                        <input
                                          type="checkbox"
                                          checked={!!checkedControls[req.id]?.[ctrl.id]}
                                          onChange={() => toggleControl(req.id, ctrl.id)}
                                          className="accent-indigo-600 flex-shrink-0"
                                        />
                                        <span className="text-[11px] text-slate-600">{ctrl.code} — {ctrl.title}</span>
                                      </label>
                                    ))
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })
                      )}
                    </div>

                    {!showLinkedOnly && reqTotal > PAGE_SIZE && (
                      <div className="flex items-center justify-between pt-2 border-t border-slate-100 flex-shrink-0 mt-2">
                        <div className="flex items-center gap-0.5">
                          <PageBtn label="◄◄" onClick={() => handlePageChange(1)} disabled={reqPage === 1} />
                          <PageBtn label="◄" onClick={() => handlePageChange(reqPage - 1)} disabled={reqPage === 1} />
                          {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
                            const start = Math.max(1, Math.min(reqPage - 2, totalPages - 4));
                            const p = start + i;
                            return <PageBtn key={p} label={String(p)} onClick={() => handlePageChange(p)} active={p === reqPage} />;
                          })}
                          <PageBtn label="►" onClick={() => handlePageChange(reqPage + 1)} disabled={reqPage >= totalPages} />
                          <PageBtn label="►►" onClick={() => handlePageChange(totalPages)} disabled={reqPage >= totalPages} />
                        </div>
                        <span className="text-[10px] text-slate-400">
                          {(reqPage - 1) * PAGE_SIZE + 1}–{Math.min(reqPage * PAGE_SIZE, reqTotal)} of {reqTotal}
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between px-6 py-4 border-t border-slate-100 flex-shrink-0">
                  <button type="button" onClick={goBack} className="px-4 py-2 text-[13px] font-medium text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors">
                    Back
                  </button>
                  <button type="button" onClick={goNext} className="px-5 py-2 text-[13px] font-semibold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 transition-colors flex items-center gap-1.5">
                    Next <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

            ) : (
              /* ── Steps 1, 2, 3, 5 ── */
              <div className="flex flex-col flex-1 min-h-0">
                <div className="flex-1 overflow-y-auto p-6">

                  {/* Step 1: Policy Setup */}
                  {step === 1 && (
                    <div>
                      <h3 className="text-[15px] font-semibold text-slate-800 mb-1">Policy Setup</h3>
                      <p className="text-[12px] text-slate-500 mb-4">Choose how to add this policy *</p>
                      <div className="space-y-3">
                        {([
                          { id: 'upload' as SetupType, title: 'Upload Policy Document', desc: 'Upload a file or import from Google Drive, Confluence, or SharePoint. Compatible files open in the editor; others are saved as attachments.' },
                          { id: 'link' as SetupType, title: 'Link an Existing Policy', desc: "Paste a URL to link an external document. It can't be edited in Secure Line." },
                          { id: 'create' as SetupType, title: 'Create a Policy', desc: "Don't have a policy yet? Draft and build your policy directly in Secure Line's editor." },
                        ] as Array<{ id: SetupType; title: string; desc: string }>).map((opt) => (
                          <label key={opt.id} className={cn('flex items-start gap-3 p-4 rounded-lg border cursor-pointer transition-colors', setupType === opt.id ? 'border-indigo-400 bg-indigo-50/60' : 'border-slate-200 hover:border-slate-300')}>
                            <input type="radio" name="setupType" checked={setupType === opt.id} onChange={() => setSetupType(opt.id)} className="mt-0.5 accent-indigo-600" />
                            <div>
                              <p className="text-[13px] font-semibold text-slate-800">{opt.title}</p>
                              <p className="text-[11px] text-slate-500 mt-0.5 leading-relaxed">{opt.desc}</p>
                            </div>
                          </label>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Step 2: Document Setup */}
                  {step === 2 && (
                    <div>
                      <h3 className="text-[15px] font-semibold text-slate-800 mb-1">Document Setup (if applicable)</h3>
                      <p className="text-[12px] text-slate-500 mb-4">Choose how you&apos;d like to add your policy to Secure Line.</p>
                      <div className="grid grid-cols-2 gap-3 mb-5">
                        {([
                          { id: 'computer' as UploadMethod, Icon: FileText, title: 'Upload from Computer', desc: 'Upload a DOC, DOCX, or PDF file' },
                          { id: 'integration' as UploadMethod, Icon: Share2, title: 'Sync via Integration', desc: 'Sync from tools Confluence, SharePoint or Google Drive' },
                        ] as Array<{ id: UploadMethod; Icon: React.ElementType; title: string; desc: string }>).map(({ id, Icon, title, desc }) => (
                          <button key={id} type="button" onClick={() => setUploadMethod(id)} className={cn('flex flex-col items-center gap-2 p-5 rounded-lg border text-center transition-colors', uploadMethod === id ? 'border-indigo-400 bg-indigo-50/60' : 'border-slate-200 hover:border-slate-300')}>
                            <Icon className="w-5 h-5 text-slate-500" />
                            <p className="text-[12px] font-semibold text-slate-700">{title}</p>
                            <p className="text-[11px] text-slate-400">{desc}</p>
                          </button>
                        ))}
                      </div>
                      <div>
                        <div className="flex items-center justify-between mb-2">
                          <span className="text-[12px] font-medium text-slate-700">Attachment *</span>
                          {uploadedFile && (
                            <button type="button" onClick={() => { setUploadedFile(null); if (fileInputRef.current) fileInputRef.current.value = ''; }} className="text-[11px] text-indigo-600 hover:underline">
                              Select Another File
                            </button>
                          )}
                        </div>
                        {!uploadedFile ? (
                          <div className="border-2 border-dashed border-slate-200 rounded-lg p-8 text-center cursor-pointer hover:border-indigo-300 transition-colors" onDrop={handleDrop} onDragOver={(e) => e.preventDefault()} onClick={() => fileInputRef.current?.click()}>
                            <Upload className="w-7 h-7 text-slate-300 mx-auto mb-2" />
                            <p className="text-[13px] font-medium text-slate-600">Upload your policy file</p>
                            <p className="text-[11px] text-slate-400 mt-1">Drag and Drop, or select a file (Max size: 100 MB)</p>
                            <p className="text-[10px] text-slate-400 mt-1">Supported formats: .DOC, .DOCX, .PDF, .XLSX, .PPT, .PPTX, .JPG, .JPEG, .PNG</p>
                            <input ref={fileInputRef} type="file" className="hidden" onChange={handleFileChange} accept=".doc,.docx,.pdf,.xlsx,.ppt,.pptx,.jpg,.jpeg,.png" />
                          </div>
                        ) : (
                          <div className="space-y-4">
                            <div className="flex items-center justify-between p-3 border border-slate-200 rounded-lg bg-slate-50">
                              <div className="flex items-center gap-2">
                                <FileText className="w-4 h-4 text-blue-400" />
                                <div>
                                  <p className="text-[12px] font-medium text-slate-700 truncate max-w-[260px]">{uploadedFile.name}</p>
                                  <p className="text-[10px] text-slate-400">Uploaded just now</p>
                                </div>
                              </div>
                              <button type="button" onClick={() => { setUploadedFile(null); if (fileInputRef.current) fileInputRef.current.value = ''; }} className="text-slate-300 hover:text-red-400 transition-colors">
                                <X className="w-4 h-4" />
                              </button>
                            </div>
                            <div>
                              <label className="text-[12px] font-medium text-slate-700 block mb-1">Note</label>
                              <textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="Add context about this document" rows={2} className="w-full border border-slate-200 rounded-lg px-3 py-2 text-[12px] text-slate-700 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-indigo-300 resize-none" />
                            </div>
                            <div>
                              <p className="text-[12px] font-medium text-slate-700 mb-2">How would you like to set up this policy?</p>
                              <div className="space-y-2">
                                {([
                                  { id: 'editor' as EditorMode, label: 'Open in editor', badge: 'Recommended', desc: 'Open and edit this file directly in Secure Line. Formatting is preserved where possible and versions are tracked automatically.' },
                                  { id: 'attachment' as EditorMode, label: 'Save as attachment', badge: undefined, desc: "Save this file as an attachment. It can't be edited in Secure Line." },
                                ] as Array<{ id: EditorMode; label: string; badge?: string; desc: string }>).map((opt) => (
                                  <label key={opt.id} className={cn('flex items-start gap-3 p-3 rounded-lg border cursor-pointer transition-colors', editorMode === opt.id ? 'border-indigo-400 bg-indigo-50/60' : 'border-slate-200 hover:border-slate-300')}>
                                    <input type="radio" name="editorMode" checked={editorMode === opt.id} onChange={() => setEditorMode(opt.id)} className="mt-0.5 accent-indigo-600" />
                                    <div className="flex-1">
                                      <div className="flex items-center gap-2">
                                        <span className="text-[12px] font-semibold text-slate-700">{opt.label}</span>
                                        {opt.badge && <span className="text-[10px] text-indigo-600 font-semibold">{opt.badge}</span>}
                                      </div>
                                      <p className="text-[11px] text-slate-400 mt-0.5 leading-relaxed">{opt.desc}</p>
                                    </div>
                                  </label>
                                ))}
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Step 3: Policy Details */}
                  {step === 3 && (
                    <div>
                      <h3 className="text-[15px] font-semibold text-slate-800 mb-4">Policy Details</h3>
                      <div className="flex items-start gap-2 bg-red-50 border border-red-200 rounded-lg p-3 mb-5">
                        <AlertCircle className="w-4 h-4 text-red-500 flex-shrink-0 mt-0.5" />
                        <p className="text-[12px] text-red-600 leading-relaxed">This policy doesn&apos;t have enough information for AI-based pre-fill. Manually enter the relevant details below.</p>
                      </div>
                      <div className="space-y-4">
                        <div>
                          <label className="text-[12px] font-medium text-slate-700 block mb-1">
                            Policy Name <span className="text-red-500">*</span>
                          </label>
                          <input
                            type="text"
                            placeholder="Type the Policy Name"
                            value={policyName}
                            onChange={(e) => {
                              setPolicyName(e.target.value.slice(0, 255));
                              if (fieldErrors.policyName) setFieldErrors((prev) => { const e = { ...prev }; delete e.policyName; return e; });
                            }}
                            className={cn(
                              'w-full border rounded-lg px-3 py-2 text-[13px] text-slate-700 placeholder:text-slate-400 focus:outline-none focus:ring-1',
                              fieldErrors.policyName ? 'border-red-400 focus:ring-red-300' : 'border-slate-200 focus:ring-indigo-300',
                            )}
                          />
                          {fieldErrors.policyName && <p className="text-[11px] text-red-500 mt-0.5">{fieldErrors.policyName}</p>}
                          <p className="text-[10px] text-slate-400 mt-0.5 text-right">{policyName.length}/255</p>
                        </div>
                        <div>
                          <label className="text-[12px] font-medium text-slate-700 block mb-1">Policy Requirement</label>
                          <textarea
                            placeholder="Type Policy Requirement"
                            value={policyRequirement}
                            onChange={(e) => setPolicyRequirement(e.target.value.slice(0, 10000))}
                            rows={3}
                            className="w-full border border-slate-200 rounded-lg px-3 py-2 text-[13px] text-slate-700 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-indigo-300 resize-none"
                          />
                          <p className="text-[10px] text-slate-400 mt-0.5 text-right">{policyRequirement.length}/10,000</p>
                        </div>
                        <div>
                          <label className="text-[12px] font-medium text-slate-700 block mb-1">
                            Assignee <span className="text-red-500">*</span>
                          </label>
                          <select
                            value={assigneeId}
                            onChange={(e) => {
                              setAssigneeId(e.target.value);
                              if (fieldErrors.assigneeId) setFieldErrors((prev) => { const e = { ...prev }; delete e.assigneeId; return e; });
                            }}
                            className={cn(
                              'w-full border rounded-lg px-3 py-2 text-[13px] text-slate-700 focus:outline-none focus:ring-1',
                              fieldErrors.assigneeId ? 'border-red-400 focus:ring-red-300' : 'border-slate-200 focus:ring-indigo-300',
                            )}
                          >
                            <option value="">Select Assignee</option>
                            {users.map((u) => <option key={u.id} value={u.id}>{u.fullName}</option>)}
                          </select>
                          {fieldErrors.assigneeId && <p className="text-[11px] text-red-500 mt-0.5">{fieldErrors.assigneeId}</p>}
                        </div>
                        <div className="grid grid-cols-2 gap-3">
                          <div>
                            <label className="text-[12px] font-medium text-slate-700 block mb-1">
                              Recurrence <span className="text-red-500">*</span>
                            </label>
                            <select
                              value={recurrence}
                              onChange={(e) => {
                                setRecurrence(e.target.value);
                                if (fieldErrors.recurrence) setFieldErrors((prev) => { const e = { ...prev }; delete e.recurrence; return e; });
                              }}
                              className={cn(
                                'w-full border rounded-lg px-3 py-2 text-[13px] text-slate-500 focus:outline-none focus:ring-1',
                                fieldErrors.recurrence ? 'border-red-400 focus:ring-red-300' : 'border-slate-200 focus:ring-indigo-300',
                              )}
                            >
                              <option value="">Select Recurrence</option>
                              <option>Annually</option><option>Semi-Annually</option><option>Quarterly</option><option>Monthly</option>
                            </select>
                            {fieldErrors.recurrence && <p className="text-[11px] text-red-500 mt-0.5">{fieldErrors.recurrence}</p>}
                          </div>
                          <div>
                            <label className="text-[12px] font-medium text-slate-700 block mb-1">
                              Department <span className="text-red-500">*</span>
                            </label>
                            <select
                              value={department}
                              onChange={(e) => {
                                setDepartment(e.target.value);
                                if (fieldErrors.department) setFieldErrors((prev) => { const e = { ...prev }; delete e.department; return e; });
                              }}
                              className={cn(
                                'w-full border rounded-lg px-3 py-2 text-[13px] text-slate-500 focus:outline-none focus:ring-1',
                                fieldErrors.department ? 'border-red-400 focus:ring-red-300' : 'border-slate-200 focus:ring-indigo-300',
                              )}
                            >
                              <option value="">Select Department</option>
                              <option>ADMIN</option><option>GOV</option><option>IT</option><option>HR</option><option>LEGAL</option><option>FINANCE</option>
                            </select>
                            {fieldErrors.department && <p className="text-[11px] text-red-500 mt-0.5">{fieldErrors.department}</p>}
                          </div>
                        </div>
                        <div>
                          <label className="text-[12px] font-medium text-slate-700 block mb-1">Entities</label>
                          <select className="w-full border border-slate-200 rounded-lg px-3 py-2 text-[13px] text-slate-500 focus:outline-none focus:ring-1 focus:ring-indigo-300">
                            <option>Organization Wide</option>
                          </select>
                        </div>
                        <div>
                          <label className="text-[12px] font-medium text-slate-700 flex items-center gap-1 mb-1">
                            Effort Estimate
                            <span className="inline-flex items-center justify-center w-3.5 h-3.5 rounded-full bg-slate-200 text-slate-500 text-[9px]" title="Estimated effort to implement">?</span>
                          </label>
                          <select value={effortEstimate} onChange={(e) => setEffortEstimate(e.target.value)} className="w-full border border-slate-200 rounded-lg px-3 py-2 text-[13px] text-slate-500 focus:outline-none focus:ring-1 focus:ring-indigo-300">
                            <option value="">Select Effort Estimate</option>
                            <option>Low</option><option>Medium</option><option>High</option><option>N/A</option>
                          </select>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Step 5: Review */}
                  {step === 5 && (
                    <div>
                      <h3 className="text-[15px] font-semibold text-slate-800 mb-4">Review</h3>
                      <div className="space-y-4">
                        <div className="border border-slate-100 rounded-xl divide-y divide-slate-100">
                          <ReviewRow label="Policy Document">
                            {uploadedFile
                              ? <span className="flex items-center gap-1.5 text-[12px] text-slate-700"><FileText className="w-3.5 h-3.5 text-blue-400" />{uploadedFile.name}</span>
                              : <span className="text-[12px] text-slate-400">—</span>}
                          </ReviewRow>
                          <ReviewRow label="Note"><span className="text-[12px] text-slate-400">{note || '—'}</span></ReviewRow>
                          <ReviewRow label="Setup">
                            <span className="text-[12px] text-slate-700">{editorMode === 'editor' ? 'Open in editor' : 'Save as attachment'}</span>
                          </ReviewRow>
                        </div>
                        <div className="border border-slate-100 rounded-xl divide-y divide-slate-100">
                          <ReviewRow label="Policy Name"><span className="text-[12px] text-slate-700">{policyName || '—'}</span></ReviewRow>
                          <ReviewRow label="Requirement"><span className="text-[12px] text-slate-400 line-clamp-3">{policyRequirement || '—'}</span></ReviewRow>
                          <div className="p-4">
                            <div className="flex flex-wrap gap-4">
                              {[
                                { label: 'Assignee', value: assigneeName || '—' },
                                { label: 'Recurrence', value: recurrence || '—' },
                                { label: 'Department', value: department || '—' },
                                { label: 'Entities', value: 'Organization Wide' },
                                { label: 'Effort Estimate', value: effortEstimate || '—' },
                              ].map((f) => (
                                <div key={f.label} className="flex flex-col gap-1">
                                  <span className="text-[10px] text-slate-400 font-medium">{f.label}</span>
                                  <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[11px] font-medium">{f.value}</span>
                                </div>
                              ))}
                            </div>
                          </div>
                        </div>
                        {linkedCount > 0 && (
                          <div>
                            <p className="text-[12px] font-semibold text-slate-700 mb-2">Linked Requirements ({linkedCount})</p>
                            <div className="border border-slate-100 rounded-xl p-4 space-y-2">
                              {linkedReqObjects.map((r) => (
                                <div key={r.id} className="flex items-start gap-2">
                                  <Check className="w-3.5 h-3.5 text-emerald-500 flex-shrink-0 mt-0.5" />
                                  <span className="text-[11px] text-slate-600">{r.code} — {r.title}</span>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* Footer for steps 1, 2, 3, 5 */}
                <div className="flex items-center justify-between px-6 py-4 border-t border-slate-100 flex-shrink-0">
                  {step > 1 ? (
                    <button type="button" onClick={goBack} className="px-4 py-2 text-[13px] font-medium text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors">
                      Back
                    </button>
                  ) : (
                    <button type="button" onClick={onClose} className="px-4 py-2 text-[13px] font-medium text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors">
                      Cancel
                    </button>
                  )}
                  {step < 5 ? (
                    <button
                      type="button"
                      onClick={goNext}
                      disabled={!canProceed()}
                      className={cn(
                        'px-5 py-2 text-[13px] font-semibold text-white rounded-lg flex items-center gap-1.5 transition-colors',
                        canProceed() ? 'bg-indigo-600 hover:bg-indigo-700' : 'bg-slate-200 text-slate-400 cursor-not-allowed',
                      )}
                    >
                      Next <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        onSave?.({
                          name: policyName,
                          requirement: policyRequirement,
                          effortEstimate: effortEstimate || 'N/A',
                          assignee: assigneeName || null,
                          department: department || 'GOV',
                          frameworks: linkedFrameworkNames,
                          recurrence,
                          linkedRequirements: linkedReqObjects,
                        });
                        onClose();
                      }}
                      className="px-5 py-2 text-[13px] font-semibold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 transition-colors"
                    >
                      Save
                    </button>
                  )}
                </div>
              </div>
            )}

          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
