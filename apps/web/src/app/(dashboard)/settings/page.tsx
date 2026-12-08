'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  Save, Bell, Shield, Globe, Webhook, Key, Loader2, Plug,
  ArrowRight, ChevronRight, AlertCircle, Plus, X, Copy, Check,
  ChevronDown, ChevronUp,
} from 'lucide-react';
import * as Tabs from '@radix-ui/react-tabs';
import * as Switch from '@radix-ui/react-switch';
import { cn } from '@/lib/utils';
import { useUIStore } from '@/stores/ui-store';
import { useAuth } from '@/hooks/use-auth';
import {
  useCurrentTenant, useUpdateTenant,
  useApiKeys, useCreateApiKey, useRevokeApiKey,
} from '@/hooks/api/use-live-data';
import { MfaPanel } from '@/components/auth/mfa-panel';

// ── Shared primitives ─────────────────────────────────────────

function SettingRow({ label, description, children }: { label: string; description?: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 py-2.5 border-b border-slate-100 last:border-0">
      <div className="min-w-0">
        <p className="text-sm font-medium text-slate-800">{label}</p>
        {description && <p className="text-xs text-slate-500 mt-0.5">{description}</p>}
      </div>
      <div className="flex-shrink-0">{children}</div>
    </div>
  );
}

function SwitchControl({ checked, onCheckedChange }: { checked: boolean; onCheckedChange: (v: boolean) => void }) {
  return (
    <Switch.Root
      checked={checked}
      onCheckedChange={onCheckedChange}
      className={cn(
        'w-9 h-5 rounded-full relative transition-colors outline-none cursor-pointer',
        checked ? 'bg-indigo-600' : 'bg-slate-200'
      )}
    >
      <Switch.Thumb className={cn(
        'block w-4 h-4 rounded-full bg-white shadow-sm transition-transform translate-x-0.5',
        checked && 'translate-x-[18px]'
      )} />
    </Switch.Root>
  );
}

// ── Create API Key modal ──────────────────────────────────────

const AVAILABLE_SCOPES = [
  'controls:read', 'controls:write',
  'findings:read', 'findings:write',
  'evidence:read', 'evidence:write',
  'risks:read', 'risks:write',
  'audits:read', 'audits:write',
];

interface CreateKeyModalProps {
  onClose: () => void;
}

function CreateKeyModal({ onClose }: CreateKeyModalProps) {
  const createKey = useCreateApiKey();
  const [name, setName] = useState('');
  const [scopes, setScopes] = useState<string[]>(['controls:read']);
  const [createdKey, setCreatedKey] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggleScope = (scope: string) => {
    setScopes((prev) =>
      prev.includes(scope) ? prev.filter((s) => s !== scope) : [...prev, scope]
    );
  };

  const handleCreate = async () => {
    if (!name.trim()) { setError('Key name is required'); return; }
    setError(null);
    try {
      const result = await createKey.mutateAsync({ name: name.trim(), scopes });
      setCreatedKey(result.key);
    } catch (err: any) {
      setError(err?.message ?? 'Failed to create API key');
    }
  };

  const handleCopy = () => {
    if (createdKey) {
      navigator.clipboard.writeText(createdKey);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-md">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <h2 className="text-base font-semibold text-slate-900">
            {createdKey ? 'API Key Created' : 'Create API Key'}
          </h2>
          <button onClick={onClose} className="p-1 rounded text-slate-400 hover:text-slate-600 transition-colors">
            <X className="w-4 h-4" />
          </button>
        </div>

        {createdKey ? (
          <div className="p-5 space-y-4">
            <div className="rounded-lg bg-amber-50 border border-amber-200 px-4 py-3 text-sm text-amber-800">
              Copy this key now — it will not be shown again.
            </div>
            <div>
              <label className="form-label">Your API Key</label>
              <div className="flex gap-2 mt-1">
                <input
                  readOnly
                  value={createdKey}
                  className="form-input font-mono text-xs flex-1 bg-slate-50"
                />
                <button
                  onClick={handleCopy}
                  className={cn('btn text-xs h-9 px-3 gap-1.5 flex-shrink-0', copied ? 'btn-primary' : 'btn-secondary')}
                >
                  {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? 'Copied' : 'Copy'}
                </button>
              </div>
            </div>
            <button onClick={onClose} className="btn btn-primary w-full text-sm">Done</button>
          </div>
        ) : (
          <div className="p-5 space-y-4">
            {error && (
              <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                <AlertCircle className="w-4 h-4 flex-shrink-0" />
                {error}
              </div>
            )}
            <div>
              <label className="form-label">Key Name</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. CI/CD Pipeline"
                className="form-input"
                autoFocus
              />
            </div>
            <div>
              <label className="form-label mb-2">Scopes</label>
              <div className="grid grid-cols-2 gap-1.5">
                {AVAILABLE_SCOPES.map((scope) => (
                  <label key={scope} className="flex items-center gap-2 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={scopes.includes(scope)}
                      onChange={() => toggleScope(scope)}
                      className="w-3.5 h-3.5 rounded accent-indigo-600"
                    />
                    <span className="text-xs font-mono text-slate-700">{scope}</span>
                  </label>
                ))}
              </div>
            </div>
            <div className="flex gap-2 pt-1">
              <button onClick={onClose} className="btn btn-secondary text-sm flex-1">Cancel</button>
              <button
                onClick={handleCreate}
                disabled={createKey.isPending}
                className="btn btn-primary text-sm flex-1 gap-2"
              >
                {createKey.isPending && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Create Key
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ── Page ──────────────────────────────────────────────────────

export default function SettingsPage() {
  const { setBreadcrumbs } = useUIStore();
  const { tenant: authTenant } = useAuth();
  const [activeTab, setActiveTab] = useState('general');
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const { data: liveTenant, isLoading: tenantLoading, isDemoMode } = useCurrentTenant();
  const updateTenant = useUpdateTenant();

  // API Keys
  const { data: apiKeys = [], isLoading: keysLoading } = useApiKeys();
  const revokeKey = useRevokeApiKey();
  const [showCreateKey, setShowCreateKey] = useState(false);
  const [revokingId, setRevokingId] = useState<string | null>(null);

  const tenantSnapshot = useMemo(() => {
    const t = liveTenant ?? (authTenant as any) ?? {};
    const settings = (t.settings ?? {}) as Record<string, any>;
    return { id: t.id as string | undefined, name: (t.name ?? '') as string, settings };
  }, [liveTenant, authTenant]);

  // ── Form state ──────────────────────────────────────────────
  const [workspaceName, setWorkspaceName] = useState('');
  const [timezone, setTimezone] = useState('America/New_York');
  const [dateFormat, setDateFormat] = useState('MMM D, YYYY');
  const [retentionDays, setRetentionDays] = useState('365');
  const [mfaRequired, setMfaRequired] = useState(true);
  const [ssoEnabled, setSsoEnabled] = useState(false);
  const [ssoProvider, setSsoProvider] = useState('okta');
  const [samlMetadataUrl, setSamlMetadataUrl] = useState('');
  const [sessionTimeout, setSessionTimeout] = useState('60');

  // Allowed email domains (Security tab)
  const [allowedDomains, setAllowedDomains] = useState<string[]>([]);
  const [domainsOpen, setDomainsOpen] = useState(false);
  const [domainsInput, setDomainsInput] = useState('');

  // Notifications
  const [emailNotifs, setEmailNotifs] = useState(true);
  const [slackNotifs, setSlackNotifs] = useState(false);
  const [slackWebhookUrl, setSlackWebhookUrl] = useState('');
  const [slackChannel, setSlackChannel] = useState('');
  const [slackOpen, setSlackOpen] = useState(false);
  const [webhookNotifs, setWebhookNotifs] = useState(false);
  const [webhookUrl, setWebhookUrl] = useState('');

  const hydratedRef = useRef(false);
  useEffect(() => {
    if (hydratedRef.current) return;
    if (!tenantSnapshot.id && !authTenant) return;
    const s = tenantSnapshot.settings;
    setWorkspaceName(tenantSnapshot.name ?? '');
    setTimezone(s.timezone ?? 'America/New_York');
    setDateFormat(s.dateFormat ?? 'MMM D, YYYY');
    setRetentionDays(String(s.dataRetentionDays ?? 365));
    setMfaRequired(Boolean(s.mfaRequired ?? true));
    setSsoEnabled(Boolean(s.ssoEnabled ?? false));
    setSsoProvider(s.ssoProvider ?? 'okta');
    setSamlMetadataUrl(s.samlMetadataUrl ?? '');
    setSessionTimeout(String(s.sessionTimeoutMinutes ?? 60));
    setAllowedDomains(Array.isArray(s.allowedEmailDomains) ? s.allowedEmailDomains : []);
    setDomainsInput((Array.isArray(s.allowedEmailDomains) ? s.allowedEmailDomains : []).join(', '));
    setEmailNotifs(Boolean(s.notifications?.email ?? true));
    setSlackNotifs(Boolean(s.notifications?.slack ?? false));
    setSlackWebhookUrl(s.slackWebhookUrl ?? '');
    setSlackChannel(s.slackChannel ?? '');
    setWebhookNotifs(Boolean(s.notifications?.webhook ?? false));
    setWebhookUrl(s.webhookUrl ?? '');
    hydratedRef.current = true;
  }, [tenantSnapshot, authTenant]);

  useEffect(() => {
    setBreadcrumbs([{ label: 'Settings', href: '/settings' }]);
  }, [setBreadcrumbs]);

  const savedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (savedTimerRef.current) clearTimeout(savedTimerRef.current); }, []);

  // Derive domain array from the text input on save (comma-separated)
  const parsedDomains = useCallback(() =>
    domainsInput
      .split(/[,\s]+/)
      .map((d) => d.trim().toLowerCase())
      .filter((d) => d.length > 0),
  [domainsInput]);

  const handleSave = async () => {
    setSaveError(null);
    if (!tenantSnapshot.id) {
      setSaveError('No tenant context available — sign out and back in to retry.');
      return;
    }
    const domains = parsedDomains();
    const patch = {
      name: workspaceName,
      settings: {
        ...(tenantSnapshot.settings ?? {}),
        timezone,
        dateFormat,
        dataRetentionDays: Number(retentionDays) || 365,
        mfaRequired,
        ssoEnabled,
        ssoProvider: ssoEnabled ? ssoProvider : null,
        samlMetadataUrl: ssoEnabled ? samlMetadataUrl : null,
        sessionTimeoutMinutes: Number(sessionTimeout) || 60,
        allowedEmailDomains: domains,
        notifications: { email: emailNotifs, slack: slackNotifs, webhook: webhookNotifs },
        slackWebhookUrl: slackNotifs ? slackWebhookUrl : null,
        slackChannel: slackNotifs ? slackChannel : null,
        webhookUrl: webhookNotifs ? webhookUrl : null,
      },
    };
    try {
      await updateTenant.mutateAsync({ id: tenantSnapshot.id, patch });
      setAllowedDomains(domains);
      setSaved(true);
      if (savedTimerRef.current) clearTimeout(savedTimerRef.current);
      savedTimerRef.current = setTimeout(() => setSaved(false), 3000);
    } catch (err: any) {
      setSaveError(err?.message ?? 'Failed to save settings');
    }
  };

  const handleRevoke = async (id: string) => {
    setRevokingId(id);
    try {
      await revokeKey.mutateAsync(id);
    } finally {
      setRevokingId(null);
    }
  };

  const saving = updateTenant.isPending;

  return (
    <div className="page-section space-y-5 max-w-[900px]">
      {showCreateKey && <CreateKeyModal onClose={() => setShowCreateKey(false)} />}

      <div className="flex items-center justify-between">
        <div>
          <h1 className="heading-1">Settings</h1>
          <p className="text-sm text-slate-500 mt-1">
            Manage your workspace configuration
            {isDemoMode ? ' · offline preview' : tenantLoading ? ' · loading…' : ''}
          </p>
        </div>
        <button
          onClick={handleSave}
          disabled={saving || tenantLoading}
          className="btn btn-primary gap-2 text-sm"
        >
          {saving ? (
            <><Loader2 className="w-4 h-4 animate-spin" />Saving…</>
          ) : saved ? (
            <><Save className="w-4 h-4" />Saved!</>
          ) : (
            <><Save className="w-4 h-4" />Save Changes</>
          )}
        </button>
      </div>

      {saveError && (
        <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          <AlertCircle className="w-4 h-4" />
          <span>{saveError}</span>
        </div>
      )}

      <Tabs.Root value={activeTab} onValueChange={setActiveTab}>
        <Tabs.List className="flex items-center gap-1 bg-slate-100 rounded-xl p-1 flex-wrap w-fit mb-5">
          {[
            { id: 'general', label: 'General', icon: Globe },
            { id: 'security', label: 'Security', icon: Shield },
            { id: 'notifications', label: 'Notifications', icon: Bell },
            { id: 'integrations', label: 'Integrations', icon: Webhook },
            { id: 'api', label: 'API Keys', icon: Key },
          ].map(({ id, label, icon: Icon }) => (
            <Tabs.Trigger
              key={id}
              value={id}
              className={cn(
                'flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition-all',
                'text-slate-500 hover:text-slate-700',
                'data-[state=active]:bg-white data-[state=active]:text-slate-900 data-[state=active]:shadow-sm data-[state=active]:border-indigo-600'
              )}
            >
              <Icon className="w-3.5 h-3.5" />
              {label}
            </Tabs.Trigger>
          ))}
        </Tabs.List>

        {/* ── General ── */}
        <Tabs.Content value="general">
          <div className="card p-5">
            <h3 className="heading-3 mb-4">Workspace Settings</h3>
            <div className="space-y-4">
              <div>
                <label className="form-label">Workspace Name</label>
                <input type="text" value={workspaceName} onChange={(e) => setWorkspaceName(e.target.value)} className="form-input" />
              </div>
              <div>
                <label className="form-label">Timezone</label>
                <select value={timezone} onChange={(e) => setTimezone(e.target.value)} className="form-input">
                  <option value="America/New_York">Eastern Time (ET)</option>
                  <option value="America/Chicago">Central Time (CT)</option>
                  <option value="America/Denver">Mountain Time (MT)</option>
                  <option value="America/Los_Angeles">Pacific Time (PT)</option>
                  <option value="Europe/London">London (GMT)</option>
                  <option value="Europe/Berlin">Berlin (CET)</option>
                  <option value="Asia/Kolkata">India (IST)</option>
                  <option value="UTC">UTC</option>
                </select>
              </div>
              <div>
                <label className="form-label">Date Format</label>
                <select value={dateFormat} onChange={(e) => setDateFormat(e.target.value)} className="form-input">
                  <option value="MMM D, YYYY">Jan 15, 2026</option>
                  <option value="MM/DD/YYYY">01/15/2026</option>
                  <option value="DD/MM/YYYY">15/01/2026</option>
                  <option value="YYYY-MM-DD">2026-01-15</option>
                </select>
              </div>
              <div>
                <label className="form-label">Data Retention (days)</label>
                <input type="number" value={retentionDays} onChange={(e) => setRetentionDays(e.target.value)} className="form-input" />
                <p className="text-xs text-slate-400 mt-1">How long to retain audit logs and activity history</p>
              </div>
            </div>
          </div>
        </Tabs.Content>

        {/* ── Security ── */}
        <Tabs.Content value="security">
          <div className="mb-5">
            <MfaPanel />
          </div>

          <div className="card p-5">
            <h3 className="heading-3 mb-0.5">Authentication &amp; Access</h3>
            <p className="text-sm text-slate-400 mb-3">Control how users authenticate to your workspace</p>

            <SettingRow label="Require MFA for all users" description="Users must enable two-factor authentication to access the platform.">
              <SwitchControl checked={mfaRequired} onCheckedChange={setMfaRequired} />
            </SettingRow>

            <SettingRow label="Single Sign-On (SSO)" description="Allow users to authenticate via your Identity Provider (Okta, Azure AD, Google).">
              <SwitchControl checked={ssoEnabled} onCheckedChange={setSsoEnabled} />
            </SettingRow>

            {ssoEnabled && (
              <div className="mt-4 p-4 bg-slate-50 rounded-lg border border-slate-200 space-y-3">
                <div>
                  <label className="form-label">SSO Provider</label>
                  <select value={ssoProvider} onChange={(e) => setSsoProvider(e.target.value)} className="form-input">
                    <option value="okta">Okta</option>
                    <option value="azure_ad">Microsoft Azure AD</option>
                    <option value="google">Google Workspace</option>
                    <option value="custom">Custom SAML</option>
                  </select>
                </div>
                <div>
                  <label className="form-label">SAML Metadata URL</label>
                  <input type="url" value={samlMetadataUrl} onChange={(e) => setSamlMetadataUrl(e.target.value)} placeholder="https://your-idp.com/saml/metadata" className="form-input" />
                </div>
              </div>
            )}

            <SettingRow label="Session Timeout (minutes)" description="Automatically sign out inactive users.">
              <select value={sessionTimeout} onChange={(e) => setSessionTimeout(e.target.value)} className="form-input w-32 py-1.5 text-sm">
                <option value="30">30 min</option>
                <option value="60">1 hour</option>
                <option value="240">4 hours</option>
                <option value="480">8 hours</option>
                <option value="0">Never</option>
              </select>
            </SettingRow>

            {/* Allowed Email Domains — inline expandable panel */}
            <div className="py-2.5 border-b border-slate-100 last:border-0">
              <div className="flex items-center justify-between">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-800">Allowed Email Domains</p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Restrict workspace access to specific email domains.
                    {allowedDomains.length > 0 && (
                      <span className="ml-1 text-indigo-600 font-medium">{allowedDomains.length} domain{allowedDomains.length !== 1 ? 's' : ''} configured</span>
                    )}
                  </p>
                </div>
                <button
                  onClick={() => setDomainsOpen((o) => !o)}
                  className="btn btn-secondary text-xs h-8 gap-1"
                >
                  Manage Domains
                  {domainsOpen ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                </button>
              </div>

              {domainsOpen && (
                <div className="mt-3 p-4 bg-slate-50 rounded-lg border border-slate-200 space-y-3">
                  <p className="text-xs text-slate-500">
                    Enter comma-separated domains (e.g. <span className="font-mono">acme.com, acme.org</span>). Leave blank to allow any domain.
                  </p>
                  <textarea
                    value={domainsInput}
                    onChange={(e) => setDomainsInput(e.target.value)}
                    placeholder="acme.com, acme.org"
                    rows={3}
                    className="form-input resize-none font-mono text-sm"
                  />
                  {allowedDomains.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {allowedDomains.map((d) => (
                        <span key={d} className="inline-flex items-center gap-1 text-xs bg-indigo-50 text-indigo-700 border border-indigo-200 rounded-full px-2.5 py-0.5 font-mono">
                          {d}
                          <button onClick={() => {
                            const next = allowedDomains.filter((x) => x !== d);
                            setAllowedDomains(next);
                            setDomainsInput(next.join(', '));
                          }}>
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                  <p className="text-xs text-slate-400">Changes are applied when you click <strong>Save Changes</strong> above.</p>
                </div>
              )}
            </div>
          </div>
        </Tabs.Content>

        {/* ── Notifications ── */}
        <Tabs.Content value="notifications">
          <div className="card p-5">
            <h3 className="heading-3 mb-1">Notification Channels</h3>
            <p className="text-sm text-slate-400 mb-5">Configure how your team receives alerts and updates</p>

            <SettingRow label="Email Notifications" description="Send notifications via email for critical events.">
              <SwitchControl checked={emailNotifs} onCheckedChange={setEmailNotifs} />
            </SettingRow>

            {/* Slack — toggle + inline config panel */}
            <div className="py-2.5 border-b border-slate-100">
              <div className="flex items-center justify-between">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-800">Slack Integration</p>
                  <p className="text-xs text-slate-500 mt-0.5">Post notifications to a Slack channel.</p>
                </div>
                <div className="flex items-center gap-2">
                  <SwitchControl checked={slackNotifs} onCheckedChange={(v) => { setSlackNotifs(v); if (v) setSlackOpen(true); }} />
                  {slackNotifs && (
                    <button
                      onClick={() => setSlackOpen((o) => !o)}
                      className="btn btn-secondary text-xs h-7 px-3 gap-1"
                    >
                      Configure
                      {slackOpen ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                    </button>
                  )}
                </div>
              </div>

              {slackNotifs && slackOpen && (
                <div className="mt-3 p-4 bg-slate-50 rounded-lg border border-slate-200 space-y-3">
                  <div>
                    <label className="form-label">Slack Incoming Webhook URL</label>
                    <input
                      type="url"
                      value={slackWebhookUrl}
                      onChange={(e) => setSlackWebhookUrl(e.target.value)}
                      placeholder="https://hooks.slack.com/services/T.../B.../..."
                      className="form-input"
                    />
                    <p className="text-xs text-slate-400 mt-1">
                      Create one at <span className="font-medium text-slate-600">api.slack.com/apps → Incoming Webhooks</span>
                    </p>
                  </div>
                  <div>
                    <label className="form-label">Channel (optional)</label>
                    <input
                      type="text"
                      value={slackChannel}
                      onChange={(e) => setSlackChannel(e.target.value)}
                      placeholder="#security-alerts"
                      className="form-input"
                    />
                    <p className="text-xs text-slate-400 mt-1">Overrides the default channel set on the webhook.</p>
                  </div>
                  <p className="text-xs text-slate-400">Changes are applied when you click <strong>Save Changes</strong> above.</p>
                </div>
              )}
            </div>

            {/* Webhook — toggle + inline URL */}
            <div className="py-2.5 last:border-0">
              <div className="flex items-center justify-between">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-800">Webhook Notifications</p>
                  <p className="text-xs text-slate-500 mt-0.5">Send event payloads to a custom URL.</p>
                </div>
                <SwitchControl checked={webhookNotifs} onCheckedChange={setWebhookNotifs} />
              </div>

              {webhookNotifs && (
                <div className="mt-3 p-4 bg-slate-50 rounded-lg border border-slate-200">
                  <label className="form-label">Webhook URL</label>
                  <input
                    type="url"
                    value={webhookUrl}
                    onChange={(e) => setWebhookUrl(e.target.value)}
                    placeholder="https://your-app.com/webhook"
                    className="form-input"
                  />
                  <p className="text-xs text-slate-400 mt-1">Changes are applied when you click <strong>Save Changes</strong> above.</p>
                </div>
              )}
            </div>
          </div>
        </Tabs.Content>

        {/* ── Integrations ── */}
        <Tabs.Content value="integrations">
          <div className="card p-5">
            <div className="flex items-start justify-between mb-5">
              <div>
                <h3 className="heading-3">Cloud Integrations</h3>
                <p className="text-sm text-slate-400 mt-0.5">
                  Connect cloud accounts and databases for automated compliance monitoring
                </p>
              </div>
              <Link href="/settings/integrations" className="btn btn-primary text-xs h-8 px-3 gap-1.5 flex items-center">
                <Plug className="w-3.5 h-3.5" />
                Manage Integrations
              </Link>
            </div>

            <div className="grid grid-cols-3 gap-3 mb-5">
              {[
                { label: 'AWS', description: 'Cloud assets & security', color: 'bg-orange-100 text-orange-700', dot: 'bg-orange-500' },
                { label: 'Oracle Cloud', description: 'OCI tenancy & compliance', color: 'bg-red-100 text-red-700', dot: 'bg-red-500' },
                { label: 'Oracle DB', description: 'Database audit & activity', color: 'bg-rose-100 text-rose-700', dot: 'bg-rose-500' },
              ].map((p) => (
                <Link
                  key={p.label}
                  href="/settings/integrations"
                  className="group flex items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 hover:border-indigo-200 hover:bg-white transition-all"
                >
                  <div className={cn('w-8 h-8 rounded-lg flex items-center justify-center text-xs font-bold flex-shrink-0', p.color)}>
                    <span className={cn('w-2 h-2 rounded-full', p.dot)} />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-800">{p.label}</p>
                    <p className="text-xs text-slate-500 truncate">{p.description}</p>
                  </div>
                  <ChevronRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-slate-600 ml-auto flex-shrink-0 transition-colors" />
                </Link>
              ))}
            </div>

            <Link
              href="/settings/integrations"
              className="group flex items-center justify-between rounded-xl border border-indigo-200 bg-indigo-50 px-5 py-4 hover:bg-indigo-100 transition-colors"
            >
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-lg bg-indigo-600 flex items-center justify-center flex-shrink-0">
                  <Plug className="w-5 h-5 text-white" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-indigo-900">Go to Integrations Hub</p>
                  <p className="text-xs text-indigo-700">View all connections, sync history, and discovered assets</p>
                </div>
              </div>
              <ArrowRight className="w-4 h-4 text-indigo-600 group-hover:translate-x-1 transition-transform" />
            </Link>
          </div>
        </Tabs.Content>

        {/* ── API Keys ── */}
        <Tabs.Content value="api">
          <div className="card p-5">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="heading-3">API Keys</h3>
                <p className="text-sm text-slate-400 mt-0.5">Manage API keys for programmatic access</p>
              </div>
              <button
                onClick={() => setShowCreateKey(true)}
                className="btn btn-primary text-xs h-8 gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                Create API Key
              </button>
            </div>

            {keysLoading ? (
              <div className="flex items-center justify-center py-8 text-slate-400 gap-2">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span className="text-sm">Loading keys…</span>
              </div>
            ) : apiKeys.length === 0 ? (
              <div className="text-center py-8 text-sm text-slate-400">
                No API keys yet. Create one to get started.
              </div>
            ) : (
              <div className="space-y-3">
                {apiKeys.map((key) => (
                  <div key={key.id} className="flex items-center justify-between p-3 rounded-lg border border-slate-200">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-slate-800">{key.name}</p>
                      <div className="flex items-center gap-3 mt-1">
                        <span className="text-xs font-mono text-slate-500">{key.prefix}…</span>
                        <span className="text-xs text-slate-400">
                          Created {new Date(key.createdAt).toLocaleDateString()}
                        </span>
                        {key.lastUsedAt && (
                          <span className="text-xs text-slate-400">
                            Last used {new Date(key.lastUsedAt).toLocaleDateString()}
                          </span>
                        )}
                      </div>
                      {key.scopes.length > 0 && (
                        <div className="flex flex-wrap gap-1 mt-1.5">
                          {key.scopes.map((scope) => (
                            <span key={scope} className="text-xs font-mono bg-slate-100 text-slate-600 rounded px-1.5 py-0.5">{scope}</span>
                          ))}
                        </div>
                      )}
                    </div>
                    <button
                      onClick={() => handleRevoke(key.id)}
                      disabled={revokingId === key.id}
                      className="btn btn-secondary text-xs h-8 px-3 text-red-600 hover:bg-red-50 flex-shrink-0 gap-1.5 ml-3"
                    >
                      {revokingId === key.id && <Loader2 className="w-3 h-3 animate-spin" />}
                      Revoke
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </Tabs.Content>
      </Tabs.Root>
    </div>
  );
}
