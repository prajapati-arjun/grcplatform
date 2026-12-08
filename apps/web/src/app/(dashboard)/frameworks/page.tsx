'use client';

import { useState, useMemo, Suspense } from 'react';
import Link from 'next/link';
import {
  Plus,
  LayoutGrid,
  List,
  Search,
  Lock,
  BookOpen,
  X,
  Crown,
  Mail,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import {
  useMyFrameworks,
  useFrameworksLibrary,
  useAdoptFramework,
  useCreateCustomFramework,
  useSetFrameworkStatus,
  type MyFramework,
  type LibraryFramework,
} from '@/hooks/api';

// ── Enable/disable toggle ─────────────────────────────────────

function StatusToggle({
  active,
  pending,
  onToggle,
}: {
  active: boolean;
  pending: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={active}
      disabled={pending}
      title={active ? 'Disable for this tenant' : 'Enable for this tenant'}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onToggle();
      }}
      className={cn(
        'relative inline-flex h-5 w-9 items-center rounded-full transition-colors flex-shrink-0',
        active ? 'bg-indigo-600' : 'bg-slate-300',
        pending && 'opacity-50 cursor-wait',
      )}
    >
      <span
        className={cn(
          'inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform',
          active ? 'translate-x-4' : 'translate-x-0.5',
        )}
      />
    </button>
  );
}

// ── Circular Progress ──────────────────────────────────────────

function CircularProgress({ pct, size = 44, label }: { pct: number; size?: number; label: string }) {
  const r = 14;
  const circ = 2 * Math.PI * r;
  const stroke = circ * (1 - pct / 100);
  const color = pct >= 70 ? '#22c55e' : pct >= 40 ? '#f59e0b' : '#ef4444';

  return (
    <div className="flex flex-col items-center gap-0.5">
      <svg width={size} height={size} viewBox="0 0 36 36">
        <circle cx="18" cy="18" r={r} fill="none" stroke="#e2e8f0" strokeWidth="3" />
        <circle
          cx="18" cy="18" r={r} fill="none"
          stroke={color} strokeWidth="3"
          strokeDasharray={circ}
          strokeDashoffset={stroke}
          strokeLinecap="round"
          transform="rotate(-90 18 18)"
        />
        <text x="18" y="21" textAnchor="middle" fontSize="7" fontWeight="bold" fill={color}>
          {pct}%
        </text>
      </svg>
      <span className="text-[9px] text-slate-500 text-center leading-tight max-w-[44px]">{label}</span>
    </div>
  );
}

// ── My Framework Card ─────────────────────────────────────────

function MyFrameworkCard({
  fw,
  onToggle,
  toggling,
}: {
  fw: MyFramework;
  onToggle: (fw: MyFramework) => void;
  toggling: boolean;
}) {
  return (
    <Link href={`/frameworks/${fw.id}`} className="block">
      <div
        className={cn(
          'bg-white border border-slate-200 rounded-lg p-4 hover:border-indigo-300 hover:shadow-sm transition-all cursor-pointer',
          !fw.isActive && 'opacity-60',
        )}
      >
        <div className="flex items-start gap-3 mb-3">
          <div className="w-8 h-8 rounded-full bg-slate-800 flex items-center justify-center flex-shrink-0">
            <span className="text-white text-[9px] font-bold leading-none text-center px-0.5">
              {fw.shortName?.substring(0, 4) ?? fw.name.substring(0, 4)}
            </span>
          </div>
          <div className="flex-1 min-w-0">
            <h3 className="text-sm font-semibold text-slate-800 truncate">{fw.name}</h3>
            {!fw.isActive && (
              <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 text-slate-500 mt-0.5 inline-block">
                Disabled
              </span>
            )}
          </div>
          <StatusToggle active={fw.isActive} pending={toggling} onToggle={() => onToggle(fw)} />
        </div>

        <div className="mb-2">
          <div className="flex items-center justify-between mb-1">
            <span className="text-xs text-slate-500">Compliant</span>
            <span className="text-sm font-bold text-indigo-600">{fw.compliancePct}%</span>
          </div>
          <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-indigo-500 rounded-full transition-all"
              style={{ width: `${fw.compliancePct}%` }}
            />
          </div>
        </div>

        <div className="flex justify-around pt-2 border-t border-slate-50">
          <CircularProgress pct={fw.policiesPct} label="Policies" />
          <CircularProgress pct={fw.evidenceTasksPct} label="Evidence Tasks" />
          <CircularProgress pct={fw.automatedTestsPct} label="Automated Tests" />
        </div>
      </div>
    </Link>
  );
}

// ── My Framework List Row ─────────────────────────────────────

function MyFrameworkListRow({
  fw,
  onToggle,
  toggling,
}: {
  fw: MyFramework;
  onToggle: (fw: MyFramework) => void;
  toggling: boolean;
}) {
  return (
    <Link href={`/frameworks/${fw.id}`} className="block">
      <div
        className={cn(
          'bg-white border border-slate-200 rounded-lg px-4 py-3 hover:border-indigo-300 hover:shadow-sm transition-all flex items-center gap-4',
          !fw.isActive && 'opacity-60',
        )}
      >
        <div className="w-7 h-7 rounded-full bg-slate-800 flex items-center justify-center flex-shrink-0">
          <span className="text-white text-[8px] font-bold">
            {fw.shortName?.substring(0, 4) ?? fw.name.substring(0, 4)}
          </span>
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-semibold text-slate-800 truncate">{fw.name}</h3>
            {!fw.isActive && (
              <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 text-slate-500 flex-shrink-0">
                Disabled
              </span>
            )}
          </div>
          <p className="text-xs text-slate-400">{fw.totalRequirements} requirements</p>
        </div>
        <div className="text-right flex-shrink-0">
          <p className="text-sm font-bold text-indigo-600">{fw.compliancePct}%</p>
          <p className="text-xs text-slate-400">compliant</p>
        </div>
        <StatusToggle active={fw.isActive} pending={toggling} onToggle={() => onToggle(fw)} />
      </div>
    </Link>
  );
}

// ── Contact CSM Modal ─────────────────────────────────────────

function ContactCsmModal({ fw, onClose }: { fw: LibraryFramework; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40" onClick={onClose}>
      <div className="bg-white rounded-xl shadow-xl p-6 max-w-sm w-full mx-4" onClick={(e) => e.stopPropagation()}>
        <div className="flex justify-center mb-3">
          <div className="w-12 h-12 rounded-full bg-amber-100 flex items-center justify-center">
            <Crown className="w-6 h-6 text-amber-500" />
          </div>
        </div>
        <h3 className="text-base font-semibold text-center text-slate-800 mb-1">Premium Framework</h3>
        <p className="text-sm text-center text-slate-500 mb-4">
          <span className="font-medium text-slate-700">{fw.name}</span> is a premium framework.
          Contact your Customer Success Manager to unlock access.
        </p>
        <div className="border-t border-slate-100 pt-4 space-y-2">
          <a
            href="mailto:support@grcsuite.com?subject=Premium Framework Access Request"
            className="flex items-center justify-center gap-2 w-full bg-indigo-600 text-white text-sm font-medium py-2 rounded-lg hover:bg-indigo-700 transition-colors"
          >
            <Mail className="w-4 h-4" />
            Contact Your CSM
          </a>
          <button
            onClick={onClose}
            className="w-full text-sm text-slate-500 py-2 hover:text-slate-700 transition-colors"
          >
            Maybe later
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Library Framework Card ────────────────────────────────────

function LibraryFrameworkCard({
  fw,
  onAdd,
}: {
  fw: LibraryFramework;
  onAdd: (fw: LibraryFramework) => void;
}) {
  const [previewOpen, setPreviewOpen] = useState(false);
  const [csmOpen, setCsmOpen] = useState(false);

  const handleAddClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (fw.isPremium) {
      setCsmOpen(true);
    } else {
      onAdd(fw);
    }
  };

  return (
    <>
      <div
        className={cn(
          'bg-white border rounded-lg p-4 transition-all cursor-pointer relative',
          fw.isPremium
            ? 'border-amber-200 hover:border-amber-400 hover:shadow-sm'
            : 'border-slate-200 hover:border-indigo-300 hover:shadow-sm',
        )}
        onClick={() => setPreviewOpen(true)}
      >
        {/* Lock / Crown badge */}
        <div className="absolute top-3 right-3">
          {fw.isPremium ? (
            <Crown className="w-3.5 h-3.5 text-amber-400" />
          ) : (
            <Lock className="w-3.5 h-3.5 text-slate-400" />
          )}
        </div>

        <div className="flex items-start gap-2 mb-3">
          <div className={cn(
            'w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0',
            fw.isPremium ? 'bg-amber-600' : 'bg-slate-700',
          )}>
            <span className="text-white text-[8px] font-bold">
              {fw.shortName?.substring(0, 3) ?? fw.name.substring(0, 3)}
            </span>
          </div>
          <div className="flex-1 min-w-0">
            <h3 className="text-xs font-semibold text-slate-700 leading-snug pr-4">{fw.name}</h3>
            {fw.isPremium && (
              <span className="text-[9px] font-semibold text-amber-600 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded mt-0.5 inline-block">
                PREMIUM
              </span>
            )}
          </div>
        </div>

        <div className="mb-1">
          <div className="flex items-center justify-between mb-1">
            <span className="text-[11px] text-slate-500">Compliant</span>
            <span className="text-xs font-bold text-slate-700">{fw.compliancePct}%</span>
          </div>
          <div className="h-1 bg-slate-100 rounded-full overflow-hidden">
            <div
              className={cn('h-full rounded-full', fw.isPremium ? 'bg-amber-400' : 'bg-slate-400')}
              style={{ width: `${fw.compliancePct}%` }}
            />
          </div>
        </div>

        <p className="text-[11px] text-slate-400 mt-2">
          Number of Requirements <span className="font-semibold text-slate-600">{fw.totalRequirements}</span>
        </p>

        <button
          className={cn(
            'mt-3 w-full text-xs text-center border rounded py-1.5 transition-colors font-medium',
            fw.isPremium
              ? 'border-amber-200 text-amber-700 hover:bg-amber-50'
              : 'border-slate-200 text-slate-600 hover:bg-slate-50',
          )}
          onClick={handleAddClick}
        >
          {fw.isPremium ? 'Contact Your CSM' : 'Add Framework'}
        </button>
      </div>

      {/* Preview popup */}
      {previewOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40" onClick={() => setPreviewOpen(false)}>
          <div className="bg-white rounded-xl shadow-xl p-6 max-w-sm w-full mx-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex justify-center mb-3">
              <div className={cn('w-12 h-12 rounded-full flex items-center justify-center', fw.isPremium ? 'bg-amber-100' : 'bg-slate-100')}>
                {fw.isPremium
                  ? <Crown className="w-6 h-6 text-amber-500" />
                  : <span className="text-slate-600 text-lg font-bold">{fw.shortName?.substring(0, 2) ?? fw.name.substring(0, 2)}</span>
                }
              </div>
            </div>
            <h3 className="text-base font-semibold text-center text-slate-800 mb-1">{fw.name}</h3>
            {fw.isPremium && (
              <p className="text-xs text-center text-amber-600 font-medium mb-2">Premium Framework</p>
            )}
            <div className="border-t border-b border-slate-100 py-3 my-3 space-y-2">
              <div className="flex justify-between text-sm">
                <span className="text-slate-500">Compliance Progress:</span>
                <span className="font-medium text-indigo-600">{fw.compliancePct}%</span>
              </div>
              {fw.description && (
                <p className="text-xs text-slate-500 leading-relaxed">{fw.description}</p>
              )}
              <div className="flex justify-between text-sm">
                <span className="text-slate-500">No of Requirements:</span>
                <span className="font-medium">{fw.totalRequirements}</span>
              </div>
            </div>
            {fw.isPremium ? (
              <button
                className="w-full bg-amber-500 text-white text-sm font-medium py-2 rounded-lg hover:bg-amber-600 transition-colors flex items-center justify-center gap-2"
                onClick={() => { setPreviewOpen(false); setCsmOpen(true); }}
              >
                <Crown className="w-4 h-4" />
                Contact Your CSM to Unlock
              </button>
            ) : (
              <button
                className="w-full bg-indigo-600 text-white text-sm font-medium py-2 rounded-lg hover:bg-indigo-700 transition-colors"
                onClick={() => { onAdd(fw); setPreviewOpen(false); }}
              >
                Add {fw.shortName} to Your Plan
              </button>
            )}
          </div>
        </div>
      )}

      {/* CSM contact modal for premium */}
      {csmOpen && <ContactCsmModal fw={fw} onClose={() => setCsmOpen(false)} />}
    </>
  );
}

// ── Add Custom Framework Modal ────────────────────────────────

function AddCustomFrameworkModal({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState('');
  const [entities, setEntities] = useState('Organization Wide');
  const create = useCreateCustomFramework();

  const handleSave = async () => {
    if (!name.trim()) return;
    await create.mutateAsync({ name: name.trim(), entities: [entities] });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
      <div className="bg-white rounded-xl shadow-xl p-6 max-w-sm w-full mx-4">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-base font-semibold text-slate-800">Add Framework</h2>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600">
            <X className="w-4 h-4" />
          </button>
        </div>
        <p className="text-xs text-slate-500 mb-4">
          Fill in the details below to create a custom compliance framework.
        </p>

        <div className="space-y-4">
          <div>
            <label className="text-xs font-medium text-slate-700 mb-1 block">
              Framework Name <span className="text-red-500">*</span>
            </label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value.slice(0, 50))}
              placeholder="Type a framework name"
              className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400"
            />
            <p className="text-right text-[10px] text-slate-400 mt-0.5">{name.length}/50</p>
          </div>
          <div>
            <label className="text-xs font-medium text-slate-700 mb-1 block">
              Entities <span className="text-red-500">*</span>
            </label>
            <select
              value={entities}
              onChange={(e) => setEntities(e.target.value)}
              className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400"
            >
              <option>Organization Wide</option>
            </select>
          </div>
        </div>

        <div className="flex gap-2 mt-6">
          <button onClick={onClose} className="flex-1 border border-slate-200 text-sm font-medium text-slate-600 py-2 rounded-lg hover:bg-slate-50 transition-colors">
            Cancel
          </button>
          <button
            onClick={handleSave}
            disabled={!name.trim() || create.isPending}
            className="flex-1 bg-indigo-600 text-white text-sm font-medium py-2 rounded-lg hover:bg-indigo-700 transition-colors disabled:opacity-50"
          >
            {create.isPending ? 'Saving…' : 'Save'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Pagination ────────────────────────────────────────────────

function Pagination({ page, totalPages, onPage }: { page: number; totalPages: number; onPage: (p: number) => void }) {
  if (totalPages <= 1) return null;

  const pages: number[] = [];
  const start = Math.max(1, page - 2);
  const end = Math.min(totalPages, page + 2);
  for (let i = start; i <= end; i++) pages.push(i);

  return (
    <div className="flex items-center gap-1 mt-4 justify-center">
      <button onClick={() => onPage(1)} disabled={page === 1} className="px-2 py-1 text-xs rounded border border-slate-200 disabled:opacity-40 hover:bg-slate-50">«</button>
      <button onClick={() => onPage(page - 1)} disabled={page === 1} className="px-2 py-1 text-xs rounded border border-slate-200 disabled:opacity-40 hover:bg-slate-50">‹</button>
      {pages.map((p) => (
        <button
          key={p}
          onClick={() => onPage(p)}
          className={cn(
            'w-7 h-7 text-xs rounded border transition-colors',
            p === page
              ? 'bg-slate-900 text-white border-slate-900'
              : 'border-slate-200 hover:bg-slate-50',
          )}
        >
          {p}
        </button>
      ))}
      <button onClick={() => onPage(page + 1)} disabled={page === totalPages} className="px-2 py-1 text-xs rounded border border-slate-200 disabled:opacity-40 hover:bg-slate-50">›</button>
      <button onClick={() => onPage(totalPages)} disabled={page === totalPages} className="px-2 py-1 text-xs rounded border border-slate-200 disabled:opacity-40 hover:bg-slate-50">»</button>
      <span className="text-xs text-slate-400 ml-1">Page {page} of {totalPages}</span>
    </div>
  );
}

// ── Main Page ─────────────────────────────────────────────────

const MY_FW_PAGE_SIZE = 12;

type SortOption = 'compliance_desc' | 'compliance_asc' | 'name_asc' | 'name_desc';

function FrameworksPageContent() {
  const [activeTab, setActiveTab] = useState<'my' | 'library'>('my');
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<SortOption>('compliance_desc');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [customModalOpen, setCustomModalOpen] = useState(false);
  const [libraryPage, setLibraryPage] = useState(1);
  const [myPage, setMyPage] = useState(1);

  const { data: myFrameworks = [], isLoading: myLoading } = useMyFrameworks('all');
  const { data: library, isLoading: libLoading } = useFrameworksLibrary(libraryPage);
  const adoptFramework = useAdoptFramework();
  const setStatus = useSetFrameworkStatus();

  const handleToggleStatus = (fw: MyFramework) => {
    setStatus.mutate({ frameworkId: fw.id, isActive: !fw.isActive });
  };
  const togglingId = setStatus.isPending ? setStatus.variables?.frameworkId : undefined;

  // Filter + sort locally (all My Frameworks are loaded in one request)
  const filteredSorted = useMemo(() => {
    let list = myFrameworks.filter((fw) =>
      fw.name.toLowerCase().includes(search.toLowerCase()) ||
      (fw.shortName ?? '').toLowerCase().includes(search.toLowerCase()),
    );

    switch (sortBy) {
      case 'compliance_desc': list = [...list].sort((a, b) => b.compliancePct - a.compliancePct); break;
      case 'compliance_asc':  list = [...list].sort((a, b) => a.compliancePct - b.compliancePct); break;
      case 'name_asc':        list = [...list].sort((a, b) => a.name.localeCompare(b.name)); break;
      case 'name_desc':       list = [...list].sort((a, b) => b.name.localeCompare(a.name)); break;
    }

    return list;
  }, [myFrameworks, search, sortBy]);

  const totalMyPages = Math.max(1, Math.ceil(filteredSorted.length / MY_FW_PAGE_SIZE));
  const pagedMy = filteredSorted.slice((myPage - 1) * MY_FW_PAGE_SIZE, myPage * MY_FW_PAGE_SIZE);

  // Reset page when filter/sort changes
  const handleSearch = (val: string) => { setSearch(val); setMyPage(1); };
  const handleSort = (val: SortOption) => { setSortBy(val); setMyPage(1); };

  const handleAdopt = async (fw: LibraryFramework) => {
    await adoptFramework.mutateAsync({ frameworkId: fw.id });
  };

  return (
    <div className="px-6 py-5 max-w-[1400px]">
      {/* Header */}
      <div className="flex items-center justify-between mb-5">
        <div className="flex items-center gap-2">
          <h1 className="text-xl font-bold text-slate-800">Frameworks</h1>
          <span className="text-sm text-slate-500 bg-slate-100 rounded-full px-2 py-0.5 font-medium">
            {myFrameworks.length}
          </span>
        </div>
        <Button
          size="sm"
          onClick={() => setCustomModalOpen(true)}
          className="gap-1.5"
        >
          <Plus className="w-4 h-4" />
          Add Custom Framework
        </Button>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-0 mb-5 bg-slate-100 rounded-lg p-0.5 w-fit">
        {(['my', 'library'] as const).map((tab) => (
          <button
            key={tab}
            className={cn(
              'px-4 py-1.5 text-sm font-medium rounded-md transition-colors',
              activeTab === tab
                ? 'bg-white text-slate-800 shadow-sm'
                : 'text-slate-500 hover:text-slate-700',
            )}
            onClick={() => setActiveTab(tab)}
          >
            {tab === 'my' ? 'My Frameworks' : 'Frameworks Library'}
          </button>
        ))}
      </div>

      {/* Controls */}
      <div className="flex items-center justify-between mb-4 gap-3">
        <div className="relative flex-1 max-w-xs">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
          <input
            value={search}
            onChange={(e) => handleSearch(e.target.value)}
            placeholder="Search by name"
            className="w-full pl-8 pr-3 py-1.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400"
          />
        </div>

        {activeTab === 'my' && (
          <div className="flex items-center gap-2">
            <select
              value={sortBy}
              onChange={(e) => handleSort(e.target.value as SortOption)}
              className="border border-slate-200 rounded-lg px-3 py-1.5 text-sm text-slate-600 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            >
              <option value="compliance_desc">Sort: Highest Compliance</option>
              <option value="compliance_asc">Sort: Lowest Compliance</option>
              <option value="name_asc">Sort: Name A–Z</option>
              <option value="name_desc">Sort: Name Z–A</option>
            </select>
            <div className="flex border border-slate-200 rounded-lg overflow-hidden">
              <button
                className={cn('px-2.5 py-1.5 transition-colors', viewMode === 'grid' ? 'bg-slate-100' : 'hover:bg-slate-50')}
                onClick={() => setViewMode('grid')}
                title="Grid view"
              >
                <LayoutGrid className="w-4 h-4 text-slate-500" />
              </button>
              <button
                className={cn('px-2.5 py-1.5 transition-colors', viewMode === 'list' ? 'bg-slate-100' : 'hover:bg-slate-50')}
                onClick={() => setViewMode('list')}
                title="List view"
              >
                <List className="w-4 h-4 text-slate-500" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* My Frameworks Tab */}
      {activeTab === 'my' && (
        <>
          {myLoading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {[1, 2, 3].map((i) => (
                <div key={i} className="bg-slate-50 border border-slate-100 rounded-lg h-48 animate-pulse" />
              ))}
            </div>
          ) : filteredSorted.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <BookOpen className="w-10 h-10 text-slate-200 mb-3" />
              <p className="text-sm text-slate-500 font-medium">
                {search ? 'No frameworks match your search' : 'No frameworks yet'}
              </p>
              <p className="text-xs text-slate-400 mt-1">
                {search
                  ? 'Try a different search term.'
                  : 'Add frameworks from the library or create a custom one.'}
              </p>
            </div>
          ) : (
            <>
              <div className={cn(
                viewMode === 'grid'
                  ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4'
                  : 'flex flex-col gap-2',
              )}>
                {pagedMy.map((fw) =>
                  viewMode === 'grid'
                    ? <MyFrameworkCard key={fw.id} fw={fw} onToggle={handleToggleStatus} toggling={togglingId === fw.id} />
                    : <MyFrameworkListRow key={fw.id} fw={fw} onToggle={handleToggleStatus} toggling={togglingId === fw.id} />,
                )}
              </div>
              <Pagination page={myPage} totalPages={totalMyPages} onPage={setMyPage} />
            </>
          )}
        </>
      )}

      {/* Library Tab */}
      {activeTab === 'library' && (
        <>
          {libLoading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {[1, 2, 3, 4, 5, 6].map((i) => (
                <div key={i} className="bg-slate-50 border border-slate-100 rounded-lg h-40 animate-pulse" />
              ))}
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {(library?.items ?? [])
                  .filter((fw) =>
                    fw.name.toLowerCase().includes(search.toLowerCase()) ||
                    (fw.shortName ?? '').toLowerCase().includes(search.toLowerCase()),
                  )
                  .map((fw) => (
                    <LibraryFrameworkCard key={fw.id} fw={fw} onAdd={handleAdopt} />
                  ))}
              </div>
              <Pagination
                page={libraryPage}
                totalPages={library?.totalPages ?? 1}
                onPage={setLibraryPage}
              />
            </>
          )}
        </>
      )}

      {customModalOpen && (
        <AddCustomFrameworkModal onClose={() => setCustomModalOpen(false)} />
      )}
    </div>
  );
}

export default function FrameworksPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-slate-400">Loading frameworks…</div>}>
      <FrameworksPageContent />
    </Suspense>
  );
}
