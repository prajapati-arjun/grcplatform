'use client';

import { useState } from 'react';
import {
  CheckCircle2,
  XCircle,
  Loader2,
  ChevronRight,
  ChevronLeft,
  Check,
  Download,
  Copy,
} from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { ProviderIcon } from './provider-icon';
import { CapabilityBadge, ALL_CAPABILITIES, CAPABILITY_LABELS } from './capability-badges';
import { useCreateIntegration, useStoreCredentials, useTestConnection } from '@/hooks/use-integrations';
import type {
  IntegrationProvider,
  IntegrationCapability,
  CreateIntegrationPayload,
  StoreCredentialsPayload,
  TestConnectionResult,
} from '@/types/integrations';

// ── Provider Definitions ──────────────────────────────────────

const PROVIDERS: {
  id: IntegrationProvider;
  name: string;
  description: string;
  badges: string[];
}[] = [
  {
    id: 'aws',
    name: 'Amazon Web Services',
    description:
      'Connect your AWS accounts to discover cloud assets, monitor compliance findings from Security Hub, Config, and Guard Duty.',
    badges: ['Security Hub', 'Config', 'IAM', 'CloudTrail'],
  },
  {
    id: 'azure',
    name: 'Microsoft Azure',
    description:
      'Connect your Azure subscription to discover cloud assets, Defender findings, and policy compliance posture.',
    badges: ['Defender', 'Policy', 'Resource Graph', 'IAM'],
  },
  {
    id: 'gcp',
    name: 'Google Cloud Platform',
    description:
      'Connect your GCP project to discover assets, sync Security Command Center findings, and collect audit evidence.',
    badges: ['SCC', 'IAM', 'Cloud Audit Logs', 'Compute'],
  },
  {
    id: 'oracle_cloud',
    name: 'Oracle Cloud Infrastructure',
    description:
      'Connect your OCI tenancy to inventory cloud resources, monitor policy compliance, and collect security posture data.',
    badges: ['Cloud Guard', 'Audit', 'IAM', 'Compartments'],
  },
  {
    id: 'oracle_db',
    name: 'Oracle Database',
    description:
      'Connect on-premise or cloud Oracle Database instances to monitor database activity, collect audit logs, and enforce access controls.',
    badges: ['Audit Vault', 'DB Activity', 'Privileges', 'Encryption'],
  },
];

// ── AWS Regions ───────────────────────────────────────────────

const AWS_REGIONS = [
  'us-east-1', 'us-east-2', 'us-west-1', 'us-west-2',
  'ca-central-1', 'eu-west-1', 'eu-west-2', 'eu-west-3',
  'eu-central-1', 'eu-north-1', 'ap-southeast-1', 'ap-southeast-2',
  'ap-northeast-1', 'ap-northeast-2', 'ap-south-1',
  'sa-east-1', 'me-south-1', 'af-south-1',
];

const OCI_REGIONS = [
  'us-ashburn-1', 'us-phoenix-1', 'us-sanjose-1',
  'ca-toronto-1', 'ca-montreal-1',
  'eu-frankfurt-1', 'eu-zurich-1', 'eu-amsterdam-1', 'uk-london-1',
  'ap-tokyo-1', 'ap-osaka-1', 'ap-seoul-1', 'ap-sydney-1', 'ap-mumbai-1',
  'sa-saopaulo-1', 'me-dubai-1', 'af-johannesburg-1',
];

// ── Step Indicator ────────────────────────────────────────────

const STEPS = ['Provider', 'Configuration', 'Credentials', 'Test & Connect'];

function StepIndicator({ current }: { current: number }) {
  return (
    <ol className="flex items-center w-full">
      {STEPS.map((step, i) => {
        const done = i < current;
        const active = i === current;
        return (
          <li
            key={step}
            className={cn(
              'flex items-center text-xs',
              i < STEPS.length - 1 && 'flex-1'
            )}
          >
            <span
              className={cn(
                'flex items-center justify-center w-6 h-6 rounded-full text-xs font-semibold flex-shrink-0 border',
                done && 'bg-blue-600 border-blue-600 text-white',
                active && 'bg-white border-blue-600 text-blue-600',
                !done && !active && 'bg-white border-slate-300 text-slate-400'
              )}
            >
              {done ? <Check className="w-3 h-3" /> : i + 1}
            </span>
            <span
              className={cn(
                'ml-1 hidden sm:inline font-medium',
                active ? 'text-blue-700' : done ? 'text-slate-600' : 'text-slate-400'
              )}
            >
              {step}
            </span>
            {i < STEPS.length - 1 && (
              <span
                className={cn(
                  'flex-1 h-px mx-2',
                  done ? 'bg-blue-600' : 'bg-slate-200'
                )}
              />
            )}
          </li>
        );
      })}
    </ol>
  );
}

// ── Form State ────────────────────────────────────────────────

interface FormState {
  // Step 1
  provider: IntegrationProvider | null;
  // Step 2 — config
  name: string;
  // AWS
  awsAccountId: string;
  awsRegion: string;
  awsAssumeRoleArn: string;
  awsExternalId: string;
  // Azure
  azureTenantId: string;
  azureSubscriptionId: string;
  // GCP
  gcpProjectId: string;
  // Oracle Cloud
  ociTenancyOcid: string;
  ociRegion: string;
  ociCompartmentOcid: string;
  // Oracle DB
  dbHost: string;
  dbPort: string;
  dbServiceName: string;
  dbUseTls: boolean;
  // Capabilities
  capabilities: IntegrationCapability[];
  // Step 3 — credentials
  awsAuthMethod: 'assume_role' | 'access_key';
  credRoleArn: string;
  credExternalId: string;
  credAccessKeyId: string;
  credSecretAccessKey: string;
  credSessionToken: string;
  azureClientId: string;
  azureClientSecret: string;
  gcpServiceAccountJson: string;
  ociUserOcid: string;
  ociFingerprint: string;
  ociPrivateKey: string;
  dbUsername: string;
  dbPassword: string;
}

const DEFAULT_FORM: FormState = {
  provider: null,
  name: '',
  awsAccountId: '',
  awsRegion: 'us-east-1',
  awsAssumeRoleArn: '',
  awsExternalId: '',
  azureTenantId: '',
  azureSubscriptionId: '',
  gcpProjectId: '',
  ociTenancyOcid: '',
  ociRegion: 'us-ashburn-1',
  ociCompartmentOcid: '',
  dbHost: '',
  dbPort: '1521',
  dbServiceName: '',
  dbUseTls: false,
  capabilities: ['evidence_collection'],
  awsAuthMethod: 'assume_role',
  credRoleArn: '',
  credExternalId: '',
  credAccessKeyId: '',
  credSecretAccessKey: '',
  credSessionToken: '',
  azureClientId: '',
  azureClientSecret: '',
  gcpServiceAccountJson: '',
  ociUserOcid: '',
  ociFingerprint: '',
  ociPrivateKey: '',
  dbUsername: '',
  dbPassword: '',
};

// ── Connect Dialog ────────────────────────────────────────────

interface ConnectDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess?: () => void;
}

export function ConnectDialog({ open, onOpenChange, onSuccess }: ConnectDialogProps) {
  const [step, setStep] = useState(0);
  const [form, setForm] = useState<FormState>(DEFAULT_FORM);
  const [testResult, setTestResult] = useState<TestConnectionResult | null>(null);
  const [isTesting, setIsTesting] = useState(false);
  const [createdId, setCreatedId] = useState<string | null>(null);
  const [generatedExternalId, setGeneratedExternalId] = useState<string>('');
  const [trustTemplate, setTrustTemplate] = useState<string | null>(null);
  const [trustTemplateCopied, setTrustTemplateCopied] = useState(false);

  const createMutation = useCreateIntegration();
  const credMutation = useStoreCredentials(createdId ?? '');
  const testMutation = useTestConnection(createdId ?? '');

  const set = (patch: Partial<FormState>) =>
    setForm((prev) => ({ ...prev, ...patch }));

  function toggleCapability(cap: IntegrationCapability) {
    set({
      capabilities: form.capabilities.includes(cap)
        ? form.capabilities.filter((c) => c !== cap)
        : [...form.capabilities, cap],
    });
  }

  function handleClose() {
    setStep(0);
    setForm(DEFAULT_FORM);
    setTestResult(null);
    setCreatedId(null);
    setGeneratedExternalId('');
    setTrustTemplate(null);
    setTrustTemplateCopied(false);
    onOpenChange(false);
  }

  function downloadTrustTemplate() {
    if (!trustTemplate) return;
    const filename = `secureline-${form.awsAccountId || 'aws'}-trust-policy.json`;
    const blob = new Blob([trustTemplate], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  async function copyTrustTemplate() {
    if (!trustTemplate) return;
    try {
      await navigator.clipboard.writeText(trustTemplate);
      setTrustTemplateCopied(true);
      window.setTimeout(() => setTrustTemplateCopied(false), 2000);
    } catch {
      // clipboard unavailable; user can still use download
    }
  }

  async function handleNext() {
    if (step === 1) {
      // Create integration record
      if (!form.provider) return;
      const payload: CreateIntegrationPayload = {
        name: form.name,
        provider: form.provider,
        capabilities: form.capabilities,
        config: buildConfig(form),
      };
      const result = await createMutation.mutateAsync(payload);
      setCreatedId(result.id);
      if (result.externalId) {
        setGeneratedExternalId(result.externalId);
        set({
          awsExternalId: result.externalId,
          credExternalId: result.externalId,
        });
      }
      if (result.iamRoleTrustTemplate) {
        setTrustTemplate(result.iamRoleTrustTemplate);
      }
      setStep(2);
    } else if (step === 2) {
      // Store credentials
      if (!createdId) return;
      await credMutation.mutateAsync(buildCredentials(form));
      setStep(3);
    } else {
      setStep((s) => Math.min(s + 1, 3));
    }
  }

  async function handleTestConnection() {
    if (!createdId) return;
    setIsTesting(true);
    setTestResult(null);
    try {
      const result = await testMutation.mutateAsync();
      setTestResult(result);
    } catch {
      setTestResult({ success: false, message: 'Connection test failed. Please verify your credentials and try again.' });
    } finally {
      setIsTesting(false);
    }
  }

  function handleFinish() {
    onSuccess?.();
    handleClose();
  }

  const canProceedStep0 = form.provider !== null;
  const canProceedStep1 =
    form.name.trim().length > 0 &&
    form.capabilities.length > 0 &&
    isConfigValid(form);
  const canProceedStep2 = isCredValid(form);

  const isLoading = createMutation.isPending || credMutation.isPending;

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent size="xl" className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Connect New Integration</DialogTitle>
          <DialogDescription>
            Link your cloud or database provider to automatically discover assets and monitor compliance.
          </DialogDescription>
        </DialogHeader>

        <StepIndicator current={step} />

        {/* ── Step 0: Provider Selection ── */}
        {step === 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mt-2">
            {PROVIDERS.map((p) => (
              <button
                key={p.id}
                onClick={() => set({ provider: p.id })}
                className={cn(
                  'text-left rounded-xl border-2 p-4 transition-all hover:shadow-md',
                  form.provider === p.id
                    ? 'border-blue-500 bg-blue-50'
                    : 'border-slate-200 hover:border-slate-300 bg-white'
                )}
              >
                <div className="mb-3">
                  <ProviderIcon provider={p.id} size="lg" withBackground />
                </div>
                <h3 className="font-semibold text-sm text-slate-900 mb-1">{p.name}</h3>
                <p className="text-xs text-slate-500 mb-3 leading-relaxed">{p.description}</p>
                <div className="flex flex-wrap gap-1">
                  {p.badges.map((b) => (
                    <span
                      key={b}
                      className="text-xs rounded bg-slate-100 text-slate-600 px-1.5 py-0.5"
                    >
                      {b}
                    </span>
                  ))}
                </div>
                {form.provider === p.id && (
                  <div className="mt-3 flex items-center gap-1 text-blue-600 text-xs font-medium">
                    <Check className="w-3.5 h-3.5" />
                    Selected
                  </div>
                )}
              </button>
            ))}
          </div>
        )}

        {/* ── Step 1: Configuration ── */}
        {step === 1 && form.provider && (
          <div className="space-y-5 mt-2">
            <div>
              <label className="form-label">Integration Name *</label>
              <input
                type="text"
                className="form-input"
                placeholder={`e.g. ${form.provider === 'aws'
                  ? 'AWS Production'
                  : form.provider === 'azure'
                    ? 'Azure Corporate Subscription'
                    : form.provider === 'gcp'
                      ? 'GCP Security Project'
                      : form.provider === 'oracle_cloud'
                        ? 'OCI Main Tenancy'
                        : 'Oracle HR DB'}`}
                value={form.name}
                onChange={(e) => set({ name: e.target.value })}
              />
            </div>

            {form.provider === 'aws' && (
              <>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="form-label">AWS Account ID *</label>
                    <input
                      type="text"
                      className="form-input font-mono"
                      placeholder="123456789012"
                      maxLength={12}
                      value={form.awsAccountId}
                      onChange={(e) => set({ awsAccountId: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className="form-label">Primary Region *</label>
                    <select
                      className="form-input"
                      value={form.awsRegion}
                      onChange={(e) => set({ awsRegion: e.target.value })}
                    >
                      {AWS_REGIONS.map((r) => (
                        <option key={r} value={r}>{r}</option>
                      ))}
                    </select>
                  </div>
                </div>
                <div>
                  <label className="form-label">Assume Role ARN</label>
                  <input
                    type="text"
                    className="form-input font-mono"
                    placeholder="arn:aws:iam::123456789012:role/SecurelineGRCRole"
                    value={form.awsAssumeRoleArn}
                    onChange={(e) => set({ awsAssumeRoleArn: e.target.value })}
                  />
                </div>
                <div>
                  <label className="form-label">External ID <span className="text-slate-400 font-normal">(optional)</span></label>
                  <input
                    type="text"
                    className="form-input font-mono"
                    placeholder="Optional external ID for cross-account trust"
                    value={form.awsExternalId}
                    onChange={(e) => set({ awsExternalId: e.target.value })}
                  />
                </div>
              </>
            )}

            {form.provider === 'azure' && (
              <>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="form-label">Tenant ID *</label>
                    <input
                      type="text"
                      className="form-input font-mono"
                      placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
                      value={form.azureTenantId}
                      onChange={(e) => set({ azureTenantId: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className="form-label">Subscription ID *</label>
                    <input
                      type="text"
                      className="form-input font-mono"
                      placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
                      value={form.azureSubscriptionId}
                      onChange={(e) => set({ azureSubscriptionId: e.target.value })}
                    />
                  </div>
                </div>
              </>
            )}

            {form.provider === 'gcp' && (
              <div>
                <label className="form-label">Project ID *</label>
                <input
                  type="text"
                  className="form-input font-mono"
                  placeholder="my-security-project"
                  value={form.gcpProjectId}
                  onChange={(e) => set({ gcpProjectId: e.target.value })}
                />
              </div>
            )}

            {form.provider === 'oracle_cloud' && (
              <>
                <div>
                  <label className="form-label">Tenancy OCID *</label>
                  <input
                    type="text"
                    className="form-input font-mono"
                    placeholder="ocid1.tenancy.oc1..aaaa..."
                    value={form.ociTenancyOcid}
                    onChange={(e) => set({ ociTenancyOcid: e.target.value })}
                  />
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="form-label">Home Region *</label>
                    <select
                      className="form-input"
                      value={form.ociRegion}
                      onChange={(e) => set({ ociRegion: e.target.value })}
                    >
                      {OCI_REGIONS.map((r) => (
                        <option key={r} value={r}>{r}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="form-label">Compartment OCID *</label>
                    <input
                      type="text"
                      className="form-input font-mono"
                      placeholder="ocid1.compartment.oc1..aaaa..."
                      value={form.ociCompartmentOcid}
                      onChange={(e) => set({ ociCompartmentOcid: e.target.value })}
                    />
                  </div>
                </div>
              </>
            )}

            {form.provider === 'oracle_db' && (
              <>
                <div className="grid grid-cols-3 gap-4">
                  <div className="col-span-2">
                    <label className="form-label">Host / IP Address *</label>
                    <input
                      type="text"
                      className="form-input"
                      placeholder="db.example.com"
                      value={form.dbHost}
                      onChange={(e) => set({ dbHost: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className="form-label">Port *</label>
                    <input
                      type="number"
                      className="form-input"
                      value={form.dbPort}
                      onChange={(e) => set({ dbPort: e.target.value })}
                    />
                  </div>
                </div>
                <div>
                  <label className="form-label">Service Name *</label>
                  <input
                    type="text"
                    className="form-input font-mono"
                    placeholder="ORCL"
                    value={form.dbServiceName}
                    onChange={(e) => set({ dbServiceName: e.target.value })}
                  />
                </div>
                <div className="flex items-center gap-3">
                  <input
                    id="useTls"
                    type="checkbox"
                    className="w-4 h-4 rounded border-slate-300 text-blue-600"
                    checked={form.dbUseTls}
                    onChange={(e) => set({ dbUseTls: e.target.checked })}
                  />
                  <label htmlFor="useTls" className="text-sm font-medium text-slate-700 cursor-pointer">
                    Use TLS / SSL encryption
                  </label>
                </div>
              </>
            )}

            {/* Capabilities */}
            <div>
              <label className="form-label">Capabilities</label>
              <p className="text-xs text-slate-500 mb-3">Select what data this integration should collect</p>
              <div className="grid grid-cols-2 gap-2">
                {ALL_CAPABILITIES.map((cap) => {
                  const enabled = form.capabilities.includes(cap);
                  return (
                    <button
                      key={cap}
                      type="button"
                      onClick={() => toggleCapability(cap)}
                      className={cn(
                        'flex items-center gap-2 rounded-lg border p-2.5 text-left transition-all',
                        enabled
                          ? 'border-blue-500 bg-blue-50'
                          : 'border-slate-200 hover:border-slate-300'
                      )}
                    >
                      <div
                        className={cn(
                          'w-4 h-4 rounded border flex items-center justify-center flex-shrink-0',
                          enabled ? 'bg-blue-600 border-blue-600' : 'border-slate-300'
                        )}
                      >
                        {enabled && <Check className="w-3 h-3 text-white" />}
                      </div>
                      <span className="text-xs font-medium text-slate-700">
                        {CAPABILITY_LABELS[cap]}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* ── Step 2: Credentials ── */}
        {step === 2 && form.provider && (
          <div className="space-y-5 mt-2">
            <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-800">
              Credentials are encrypted at rest using AES-256 and are never logged or exposed in the UI.
            </div>

            {form.provider === 'aws' && (
              <>
                <div>
                  <label className="form-label">Authentication Method</label>
                  <div className="grid grid-cols-2 gap-3 mt-1">
                    {[
                      { id: 'assume_role' as const, label: 'IAM Role (Assume Role)', desc: 'Recommended — more secure, no long-lived keys' },
                      { id: 'access_key' as const, label: 'Access Key', desc: 'For environments where role assumption is not available' },
                    ].map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => set({ awsAuthMethod: m.id })}
                        className={cn(
                          'text-left rounded-lg border p-3 transition-all',
                          form.awsAuthMethod === m.id
                            ? 'border-blue-500 bg-blue-50'
                            : 'border-slate-200 hover:border-slate-300'
                        )}
                      >
                        <p className="text-sm font-medium text-slate-800">{m.label}</p>
                        <p className="text-xs text-slate-500 mt-0.5">{m.desc}</p>
                      </button>
                    ))}
                  </div>
                </div>

                {form.awsAuthMethod === 'assume_role' ? (
                  <>
                    <div>
                      <label className="form-label">Role ARN *</label>
                      <input
                        type="text"
                        className="form-input font-mono"
                        placeholder="arn:aws:iam::123456789012:role/SecurelineGRCRole"
                        value={form.credRoleArn}
                        onChange={(e) => set({ credRoleArn: e.target.value })}
                      />
                    </div>
                    <div>
                      <label className="form-label">External ID <span className="text-slate-400 font-normal">(optional)</span></label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      className="form-input font-mono"
                      value={form.credExternalId}
                      onChange={(e) => set({ credExternalId: e.target.value })}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => void navigator.clipboard.writeText(form.credExternalId || generatedExternalId)}
                      disabled={!(form.credExternalId || generatedExternalId)}
                    >
                      Copy
                    </Button>
                  </div>
                  {(form.credExternalId || generatedExternalId) && (
                    <p className="text-xs text-slate-500 mt-1">
                      Use this External ID in your AWS role trust policy.
                    </p>
                  )}
                    </div>

                    {trustTemplate && (
                      <div className="rounded-lg border border-blue-200 bg-blue-50 p-4">
                        <div className="flex items-start justify-between gap-3 mb-2">
                          <div>
                            <h4 className="text-sm font-semibold text-blue-900">
                              IAM Role Trust Policy
                            </h4>
                            <p className="text-xs text-blue-700 mt-0.5">
                              Paste this into your AWS CloudFormation template or attach to a new IAM role. The External ID above is already baked in.
                            </p>
                          </div>
                          <div className="flex gap-2 flex-shrink-0">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={copyTrustTemplate}
                              className="gap-1.5 text-xs"
                            >
                              {trustTemplateCopied ? (
                                <>
                                  <Check className="w-3.5 h-3.5" />
                                  Copied
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3.5 h-3.5" />
                                  Copy
                                </>
                              )}
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={downloadTrustTemplate}
                              className="gap-1.5 text-xs"
                            >
                              <Download className="w-3.5 h-3.5" />
                              Download
                            </Button>
                          </div>
                        </div>
                        <pre className="text-[11px] font-mono bg-white border border-blue-100 rounded p-3 overflow-x-auto max-h-48 leading-relaxed text-slate-700">
                          {trustTemplate}
                        </pre>
                        <p className="text-[11px] text-blue-700 mt-2">
                          AWS Console → IAM → Roles → Create role → Custom trust policy → paste this JSON → attach a ReadOnly + SecurityAudit policy.
                        </p>
                      </div>
                    )}
                  </>
                ) : (
                  <>
                    <div>
                      <label className="form-label">Access Key ID *</label>
                      <input
                        type="text"
                        className="form-input font-mono"
                        placeholder="AKIAIOSFODNN7EXAMPLE"
                        value={form.credAccessKeyId}
                        onChange={(e) => set({ credAccessKeyId: e.target.value })}
                      />
                    </div>
                    <div>
                      <label className="form-label">Secret Access Key *</label>
                      <input
                        type="password"
                        className="form-input font-mono"
                        placeholder="••••••••••••••••••••••••••••••••••••"
                        value={form.credSecretAccessKey}
                        onChange={(e) => set({ credSecretAccessKey: e.target.value })}
                      />
                    </div>
                    <div>
                      <label className="form-label">
                        Session token{' '}
                        <span className="text-slate-400 font-normal">
                          {form.credAccessKeyId.trim().toUpperCase().startsWith('ASIA') ? '(required for ASIA keys)' : '(optional — only for temporary STS keys)'}
                        </span>
                      </label>
                      <textarea
                        className="form-input font-mono text-xs min-h-[72px] resize-y"
                        placeholder="Required when Access Key ID starts with ASIA…"
                        value={form.credSessionToken}
                        onChange={(e) => set({ credSessionToken: e.target.value })}
                        spellCheck={false}
                      />
                    </div>
                  </>
                )}
              </>
            )}

            {form.provider === 'azure' && (
              <>
                <div>
                  <label className="form-label">Client ID *</label>
                  <input
                    type="text"
                    className="form-input font-mono"
                    placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
                    value={form.azureClientId}
                    onChange={(e) => set({ azureClientId: e.target.value })}
                  />
                </div>
                <div>
                  <label className="form-label">Client Secret *</label>
                  <input
                    type="password"
                    className="form-input font-mono"
                    placeholder="••••••••••••••••••••"
                    value={form.azureClientSecret}
                    onChange={(e) => set({ azureClientSecret: e.target.value })}
                  />
                </div>
              </>
            )}

            {form.provider === 'gcp' && (
              <div>
                <label className="form-label">Service Account JSON Key *</label>
                <textarea
                  className="form-input font-mono text-xs min-h-[140px] resize-y"
                  placeholder='{"type":"service_account","project_id":"...","client_email":"...","private_key":"-----BEGIN PRIVATE KEY-----\\n..."}'
                  value={form.gcpServiceAccountJson}
                  onChange={(e) => set({ gcpServiceAccountJson: e.target.value })}
                />
              </div>
            )}

            {form.provider === 'oracle_cloud' && (
              <>
                <div>
                  <label className="form-label">User OCID *</label>
                  <input
                    type="text"
                    className="form-input font-mono"
                    placeholder="ocid1.user.oc1..aaaa..."
                    value={form.ociUserOcid}
                    onChange={(e) => set({ ociUserOcid: e.target.value })}
                  />
                </div>
                <div>
                  <label className="form-label">API Key Fingerprint *</label>
                  <input
                    type="text"
                    className="form-input font-mono"
                    placeholder="aa:bb:cc:dd:ee:ff:00:11:22:33:44:55:66:77:88:99"
                    value={form.ociFingerprint}
                    onChange={(e) => set({ ociFingerprint: e.target.value })}
                  />
                </div>
                <div>
                  <label className="form-label">Private Key (PEM) *</label>
                  <textarea
                    className="form-input font-mono text-xs min-h-[120px] resize-y"
                    placeholder="-----BEGIN RSA PRIVATE KEY-----&#10;...&#10;-----END RSA PRIVATE KEY-----"
                    value={form.ociPrivateKey}
                    onChange={(e) => set({ ociPrivateKey: e.target.value })}
                  />
                </div>
              </>
            )}

            {form.provider === 'oracle_db' && (
              <>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="form-label">Username *</label>
                    <input
                      type="text"
                      className="form-input"
                      placeholder="grc_readonly"
                      value={form.dbUsername}
                      onChange={(e) => set({ dbUsername: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className="form-label">Password *</label>
                    <input
                      type="password"
                      className="form-input"
                      placeholder="••••••••••••"
                      value={form.dbPassword}
                      onChange={(e) => set({ dbPassword: e.target.value })}
                    />
                  </div>
                </div>
                <div>
                  <label className="form-label">Oracle Wallet File <span className="text-slate-400 font-normal">(optional, for mTLS)</span></label>
                  <input
                    type="file"
                    className="form-input text-sm"
                    accept=".zip,.sso"
                  />
                  <p className="text-xs text-slate-400 mt-1">Upload a .zip wallet archive for Autonomous Database or mutual TLS connections</p>
                </div>
              </>
            )}
          </div>
        )}

        {/* ── Step 3: Test & Confirm ── */}
        {step === 3 && (
          <div className="space-y-5 mt-2">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-5">
              <h4 className="font-semibold text-slate-800 mb-3">Configuration Summary</h4>
              <dl className="space-y-2 text-sm">
                <div className="flex justify-between">
                  <dt className="text-slate-500">Integration</dt>
                  <dd className="font-medium text-slate-800">{form.name}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500">Provider</dt>
                  <dd className="font-medium text-slate-800">
                    {form.provider === 'aws'
                      ? 'Amazon Web Services'
                      : form.provider === 'azure'
                        ? 'Microsoft Azure'
                        : form.provider === 'gcp'
                          ? 'Google Cloud Platform'
                          : form.provider === 'oracle_cloud'
                            ? 'Oracle Cloud'
                            : 'Oracle Database'}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500">Capabilities</dt>
                  <dd className="flex flex-wrap gap-1 justify-end">
                    {form.capabilities.map((c) => (
                      <CapabilityBadge key={c} capability={c} />
                    ))}
                  </dd>
                </div>
              </dl>
            </div>

            <div className="flex flex-col items-center gap-4 py-4">
              {testResult === null ? (
                <>
                  <p className="text-sm text-slate-600 text-center">
                    Test the connection to verify your credentials before activating this integration.
                  </p>
                  <Button
                    onClick={handleTestConnection}
                    disabled={isTesting}
                    className="gap-2"
                  >
                    {isTesting ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        Testing Connection…
                      </>
                    ) : (
                      'Test Connection'
                    )}
                  </Button>
                </>
              ) : testResult.success ? (
                <div className="w-full rounded-xl border border-green-200 bg-green-50 p-5 text-center">
                  <CheckCircle2 className="w-10 h-10 text-green-600 mx-auto mb-2" />
                  <h4 className="font-semibold text-green-800 mb-1">Connection Successful</h4>
                  <p className="text-sm text-green-700 mb-3">{testResult.message}</p>
                  {testResult.details && (
                    <dl className="text-xs text-left space-y-1 bg-green-100 rounded-lg p-3">
                      {Object.entries(testResult.details).map(([k, v]) => (
                        <div key={k} className="flex justify-between">
                          <dt className="text-green-700 capitalize">{k.replace(/_/g, ' ')}</dt>
                          <dd className="font-mono text-green-900">{v}</dd>
                        </div>
                      ))}
                    </dl>
                  )}
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleTestConnection}
                    className="mt-3 gap-1.5 text-xs"
                  >
                    Test Again
                  </Button>
                </div>
              ) : (
                <div className="w-full rounded-xl border border-red-200 bg-red-50 p-5 text-center">
                  <XCircle className="w-10 h-10 text-red-600 mx-auto mb-2" />
                  <h4 className="font-semibold text-red-800 mb-1">Connection Failed</h4>
                  <p className="text-sm text-red-700 mb-3">{testResult.message}</p>
                  <div className="flex justify-center gap-2">
                    <Button variant="outline" size="sm" onClick={() => setStep(2)} className="text-xs">
                      Edit Credentials
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={handleTestConnection}
                      className="gap-1.5 text-xs"
                    >
                      Retry
                    </Button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        <DialogFooter className="gap-2 mt-4">
          {step > 0 && (
            <Button
              variant="outline"
              onClick={() => setStep((s) => s - 1)}
              disabled={isLoading}
              className="gap-1.5"
            >
              <ChevronLeft className="w-4 h-4" />
              Back
            </Button>
          )}
          <Button variant="ghost" onClick={handleClose} disabled={isLoading}>
            Cancel
          </Button>

          {step < 3 && (
            <Button
              onClick={handleNext}
              disabled={
                isLoading ||
                (step === 0 && !canProceedStep0) ||
                (step === 1 && !canProceedStep1) ||
                (step === 2 && !canProceedStep2)
              }
              className="gap-1.5"
            >
              {isLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Saving…
                </>
              ) : (
                <>
                  Next
                  <ChevronRight className="w-4 h-4" />
                </>
              )}
            </Button>
          )}

          {step === 3 && testResult?.success && (
            <Button onClick={handleFinish} className="gap-1.5">
              <CheckCircle2 className="w-4 h-4" />
              Connect Integration
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ── Helpers ───────────────────────────────────────────────────

function buildConfig(form: FormState) {
  if (form.provider === 'aws') {
    return {
      accountName: form.name,
      accountId: form.awsAccountId,
      region: form.awsRegion,
      assumeRoleArn: form.awsAssumeRoleArn || undefined,
      externalId: form.awsExternalId || undefined,
      authMethod: form.awsAuthMethod,
    };
  }
  if (form.provider === 'azure') {
    return {
      subscriptionId: form.azureSubscriptionId,
      tenantId: form.azureTenantId,
    };
  }
  if (form.provider === 'gcp') {
    return {
      projectId: form.gcpProjectId,
    };
  }
  if (form.provider === 'oracle_cloud') {
    return {
      accountName: form.name,
      tenancyOcid: form.ociTenancyOcid,
      region: form.ociRegion,
      compartmentOcid: form.ociCompartmentOcid,
    };
  }
  return {
    connectionName: form.name,
    host: form.dbHost,
    port: Number(form.dbPort),
    serviceName: form.dbServiceName,
    useTls: form.dbUseTls,
  };
}

function buildCredentials(form: FormState): StoreCredentialsPayload {
  if (form.provider === 'aws') {
    if (form.awsAuthMethod === 'assume_role') {
      return {
        type: 'aws_assume_role',
        label: `IAM Role – ${form.name}`,
        roleArn: form.credRoleArn,
        externalId: form.credExternalId || undefined,
      };
    }
    return {
      type: 'aws_access_key',
      label: `Access Key – ${form.name}`,
      accessKeyId: form.credAccessKeyId,
      secretAccessKey: form.credSecretAccessKey,
      ...(form.credSessionToken.trim()
        ? { sessionToken: form.credSessionToken.trim() }
        : {}),
    };
  }
  if (form.provider === 'azure') {
    return {
      type: 'azure_service_principal',
      label: `Azure SP – ${form.name}`,
      tenantId: form.azureTenantId,
      clientId: form.azureClientId,
      clientSecret: form.azureClientSecret,
      subscriptionId: form.azureSubscriptionId,
    };
  }
  if (form.provider === 'gcp') {
    let parsed: Record<string, unknown> = {};
    try {
      parsed = JSON.parse(form.gcpServiceAccountJson);
    } catch {
      parsed = {};
    }
    return {
      type: 'gcp_service_account',
      label: `GCP SA – ${form.name}`,
      projectId: form.gcpProjectId,
      serviceAccountKey: parsed,
    };
  }
  if (form.provider === 'oracle_cloud') {
    return {
      type: 'oracle_cloud_api_key',
      label: `OCI API Key – ${form.name}`,
      userOcid: form.ociUserOcid,
      fingerprint: form.ociFingerprint,
      privateKey: form.ociPrivateKey,
    };
  }
  return {
    type: 'oracle_db_password',
    label: `DB Credentials – ${form.name}`,
    username: form.dbUsername,
    password: form.dbPassword,
  };
}

function isConfigValid(form: FormState): boolean {
  if (form.provider === 'aws') return form.awsAccountId.length === 12;
  if (form.provider === 'azure')
    return form.azureTenantId.trim().length > 0 && form.azureSubscriptionId.trim().length > 0;
  if (form.provider === 'gcp')
    return form.gcpProjectId.trim().length > 0;
  if (form.provider === 'oracle_cloud')
    return form.ociTenancyOcid.startsWith('ocid1') && form.ociCompartmentOcid.startsWith('ocid1');
  if (form.provider === 'oracle_db')
    return form.dbHost.trim().length > 0 && form.dbServiceName.trim().length > 0;
  return false;
}

function isCredValid(form: FormState): boolean {
  if (form.provider === 'aws') {
    if (form.awsAuthMethod === 'assume_role') return form.credRoleArn.startsWith('arn:');
    if (form.credAccessKeyId.trim().length <= 10 || form.credSecretAccessKey.trim().length <= 10)
      return false;
    if (form.credAccessKeyId.trim().toUpperCase().startsWith('ASIA')) {
      return form.credSessionToken.trim().length >= 20;
    }
    return true;
  }
  if (form.provider === 'azure')
    return (
      form.azureClientId.trim().length > 0 &&
      form.azureClientSecret.trim().length > 0 &&
      form.azureTenantId.trim().length > 0 &&
      form.azureSubscriptionId.trim().length > 0
    );
  if (form.provider === 'gcp') {
    if (!form.gcpProjectId.trim() || !form.gcpServiceAccountJson.trim()) return false;
    try {
      const parsed = JSON.parse(form.gcpServiceAccountJson);
      return Boolean(parsed?.client_email && parsed?.private_key);
    } catch {
      return false;
    }
  }
  if (form.provider === 'oracle_cloud')
    return form.ociUserOcid.startsWith('ocid1') && form.ociFingerprint.length > 10 && form.ociPrivateKey.includes('PRIVATE KEY');
  if (form.provider === 'oracle_db')
    return form.dbUsername.trim().length > 0 && form.dbPassword.trim().length > 0;
  return false;
}
