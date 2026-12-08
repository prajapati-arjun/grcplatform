'use client';

import { useEffect, useState } from 'react';
import { ArrowLeft, Info } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useUIStore } from '@/stores/ui-store';
import Link from 'next/link';

type Tab = 'configurations' | 'header-footer' | 'audit-log';

interface ToggleSetting {
  id: string;
  label: string;
  description: string;
  defaultOn?: boolean;
}

const SETTINGS: ToggleSetting[] = [
  {
    id: 'version-details',
    label: 'Enable Policy Version Details',
    description: 'Adds version details to your policies. You can view version details in the policy editor.',
    defaultOn: false,
  },
  {
    id: 'policy-id',
    label: 'Enable Policy ID',
    description: 'Assign unique IDs to each policy for easier tracking and reference.',
    defaultOn: false,
  },
  {
    id: 'autosave',
    label: 'Enable Policy Autosave',
    description: 'Changes save automatically as you edit.',
    defaultOn: true,
  },
  {
    id: 'approval',
    label: 'Policy Approval',
    description:
      'The policy approval option enables users to activate or deactivate the approval feature for policy changes. When activated, this option implements a review process to ensure that policy modifications align with organizational standards before they are finalized.',
    defaultOn: false,
  },
];

function Toggle({ on, onChange }: { on: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      onClick={() => onChange(!on)}
      className={cn(
        'relative inline-flex h-5 w-10 flex-shrink-0 rounded-full transition-colors duration-200 focus:outline-none',
        on ? 'bg-slate-900' : 'bg-slate-200',
      )}
      role="switch"
      aria-checked={on}
    >
      <span
        className={cn(
          'inline-block h-4 w-4 rounded-full bg-white shadow transform transition-transform duration-200 mt-0.5',
          on ? 'translate-x-5' : 'translate-x-0.5',
        )}
      />
    </button>
  );
}

function AuditLogEmptyState() {
  return (
    <div className="flex flex-col items-center justify-center py-20 text-slate-400">
      <svg className="w-16 h-16 mb-4 text-slate-200" viewBox="0 0 64 64" fill="none">
        <rect x="8" y="8" width="48" height="48" rx="8" stroke="currentColor" strokeWidth="2" fill="none" />
        <path d="M18 24h28M18 32h20M18 40h14" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      </svg>
      <p className="text-[13px] font-medium text-slate-500">No audit logs found</p>
      <p className="text-[12px] mt-1 text-slate-400">Policy changes will appear here.</p>
    </div>
  );
}

export default function PolicySettingsPage() {
  const { setBreadcrumbs } = useUIStore();
  const [activeTab, setActiveTab] = useState<Tab>('configurations');
  const [settings, setSettings] = useState<Record<string, boolean>>(
    Object.fromEntries(SETTINGS.map((s) => [s.id, s.defaultOn ?? false])),
  );
  const [headerOn, setHeaderOn] = useState(false);
  const [footerOn, setFooterOn] = useState(false);
  const [headerText, setHeaderText] = useState('');
  const [footerText, setFooterText] = useState('');

  useEffect(() => {
    setBreadcrumbs([
      { label: 'Policies', href: '/policies' },
      { label: 'Settings', href: '/policies/settings' },
    ]);
  }, [setBreadcrumbs]);

  const toggleSetting = (id: string, val: boolean) => {
    setSettings((prev) => ({ ...prev, [id]: val }));
  };

  const TABS: Array<{ id: Tab; label: string }> = [
    { id: 'configurations', label: 'Configurations' },
    { id: 'header-footer', label: 'Header and Footer' },
    { id: 'audit-log', label: 'Audit Log' },
  ];

  return (
    <div className="flex flex-col h-full">
      {/* Page header */}
      <div className="flex items-center gap-3 mb-6">
        <Link href="/policies">
          <button className="text-slate-400 hover:text-slate-200 transition-colors">
            <ArrowLeft className="w-5 h-5" />
          </button>
        </Link>
        <h1 className="text-[20px] font-bold text-white">Policy Settings</h1>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-1 mb-6 border-b border-slate-700">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={cn(
              'px-4 py-2.5 text-[13px] font-semibold transition-colors border-b-2 -mb-px',
              activeTab === tab.id
                ? 'border-indigo-500 text-indigo-400'
                : 'border-transparent text-slate-400 hover:text-slate-200',
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* ── Configurations Tab ── */}
      {activeTab === 'configurations' && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm divide-y divide-slate-100 max-w-2xl">
          {SETTINGS.map((setting) => (
            <div key={setting.id} className="flex items-start justify-between gap-6 px-6 py-5">
              <div className="flex-1">
                <p className="text-[13px] font-semibold text-slate-800">{setting.label}</p>
                <p className="text-[12px] text-slate-500 mt-1 leading-relaxed">{setting.description}</p>
              </div>
              <div className="flex-shrink-0 pt-0.5">
                <Toggle on={settings[setting.id]!} onChange={(v) => toggleSetting(setting.id, v)} />
              </div>
            </div>
          ))}
        </div>
      )}

      {/* ── Header and Footer Tab ── */}
      {activeTab === 'header-footer' && (
        <div>
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-[15px] font-semibold text-white mb-0.5">Policy Header and Footer</h2>
              <p className="text-[12px] text-slate-400">Choose what appears at the top and bottom of your exported policy PDFs.</p>
            </div>
            <button className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white text-[13px] font-semibold rounded-lg transition-colors">
              Save
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-[1fr_340px] gap-5">
            {/* Controls */}
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm divide-y divide-slate-100">
              {/* Info banner */}
              <div className="px-5 py-3 bg-indigo-50 border-b border-indigo-100 rounded-t-xl">
                <div className="flex items-start gap-2">
                  <Info className="w-4 h-4 text-indigo-500 flex-shrink-0 mt-0.5" />
                  <p className="text-[12px] text-indigo-700 leading-relaxed">
                    Header and footer aren&apos;t shown on the first page (cover page).{' '}
                    <span className="font-medium text-indigo-600 hover:underline cursor-pointer">
                      Organization name and logo are auto-fetched from Organization Info in Settings
                    </span>
                  </p>
                </div>
              </div>

              {/* Header */}
              <div className="px-5 py-4">
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2">
                    <Toggle on={headerOn} onChange={setHeaderOn} />
                    <span className="text-[13px] font-semibold text-slate-700">Header</span>
                  </div>
                  <button className="text-[12px] text-indigo-600 hover:underline font-medium">
                    Reset To Default
                  </button>
                </div>
                {headerOn && (
                  <textarea
                    value={headerText}
                    onChange={(e) => setHeaderText(e.target.value)}
                    placeholder="Type header content..."
                    rows={3}
                    className="w-full border border-slate-200 rounded-lg px-3 py-2 text-[13px] text-slate-700 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-indigo-300 resize-none"
                  />
                )}
              </div>

              {/* Footer */}
              <div className="px-5 py-4">
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2">
                    <Toggle on={footerOn} onChange={setFooterOn} />
                    <span className="text-[13px] font-semibold text-slate-700">Footer</span>
                  </div>
                  <button className="text-[12px] text-indigo-600 hover:underline font-medium">
                    Reset To Default
                  </button>
                </div>
                {footerOn && (
                  <textarea
                    value={footerText}
                    onChange={(e) => setFooterText(e.target.value)}
                    placeholder="Type footer content..."
                    rows={3}
                    className="w-full border border-slate-200 rounded-lg px-3 py-2 text-[13px] text-slate-700 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-indigo-300 resize-none"
                  />
                )}
              </div>
            </div>

            {/* Preview */}
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5">
              <p className="text-[13px] font-semibold text-slate-700 mb-4">Preview</p>
              {!headerOn && !footerOn ? (
                <div className="flex flex-col items-center justify-center h-48 text-center">
                  <svg className="w-10 h-10 text-slate-200 mb-3" viewBox="0 0 40 40" fill="none">
                    <rect x="4" y="4" width="32" height="32" rx="4" stroke="currentColor" strokeWidth="2" fill="none" />
                    <path d="M10 14h20M10 20h14M10 26h10" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                  </svg>
                  <p className="text-[12px] font-medium text-slate-500">No header or footer added</p>
                  <p className="text-[11px] text-slate-400 mt-1">
                    Your PDF will export without a header or footer.{' '}
                    <button className="text-indigo-500 hover:underline" onClick={() => setHeaderOn(true)}>Turn on header</button>
                    {' '}or{' '}
                    <button className="text-indigo-500 hover:underline" onClick={() => setFooterOn(true)}>footer</button>
                    {' '}to start customizing.
                  </p>
                </div>
              ) : (
                <div className="border border-slate-200 rounded-lg overflow-hidden">
                  <div className="h-8 bg-slate-50 border-b border-slate-200 px-3 flex items-center">
                    {headerOn
                      ? <span className="text-[10px] text-slate-600 truncate">{headerText || 'Header content...'}</span>
                      : <span className="text-[10px] text-slate-300 italic">No header</span>
                    }
                  </div>
                  <div className="h-32 bg-white flex items-center justify-center">
                    <div className="space-y-1.5 w-full px-4">
                      {[80, 65, 55, 70].map((w, i) => (
                        <div key={i} className="h-1.5 rounded-full bg-slate-100" style={{ width: `${w}%` }} />
                      ))}
                    </div>
                  </div>
                  <div className="h-8 bg-slate-50 border-t border-slate-200 px-3 flex items-center">
                    {footerOn
                      ? <span className="text-[10px] text-slate-600 truncate">{footerText || 'Footer content...'}</span>
                      : <span className="text-[10px] text-slate-300 italic">No footer</span>
                    }
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ── Audit Log Tab ── */}
      {activeTab === 'audit-log' && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm">
          <AuditLogEmptyState />
        </div>
      )}
    </div>
  );
}
