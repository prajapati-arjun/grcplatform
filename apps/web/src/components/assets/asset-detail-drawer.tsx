'use client';

import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  X, Edit, Archive, Trash2, RotateCcw, Plus, ChevronDown,
  Link as LinkIcon, Check, Loader2,
} from 'lucide-react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { cn, formatDate } from '@/lib/utils';
import { toast } from '@/components/ui/use-toast';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Sheet,
  SheetContent,
  SheetHeader,
} from '@/components/ui/sheet';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@/components/ui/tabs';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import {
  useUpdateAsset,
  useArchiveAsset,
  useRestoreAsset,
  useDeleteAsset,
  useAssetControls,
  useAddAssetControl,
  useRemoveAssetControl,
  useAssetRisks,
  useAddAssetRisk,
  useRemoveAssetRisk,
  useAssetPolicies,
  useAddAssetPolicy,
  useRemoveAssetPolicy,
  useAssetRelationships,
  useAddAssetRelationship,
  useRemoveAssetRelationship,
  useAssetAuditLog,
} from '@/hooks/api';
import { useControls, useRisks, useLivePolicies, useAssets } from '@/hooks/api';
import type { Asset, CIARating, AssetClassification, AssetEnvironment, AssetLinkedRisk, AssetLinkedPolicy, AssetRelationship, AssetRelationshipType, AssetAuditLogEntry } from '@/types/api';
import { ASSET_TYPE_LABELS } from '@/types/api';

// ── Edit schema ────────────────────────────────────────────────────────────

const editSchema = z.object({
  resourceName:         z.string().min(1).max(500),
  description:          z.string().optional(),
  region:               z.string().optional(),
  environment:          z.enum(['DEVELOPMENT', 'TEST', 'UAT', 'PRODUCTION']).optional(),
  classification:       z.enum(['PUBLIC', 'INTERNAL', 'CONFIDENTIAL', 'RESTRICTED', 'HIGHLY_RESTRICTED']).optional(),
  isCriticalData:       z.boolean().optional(),
  isMonitoringEnabled:  z.boolean().optional(),
  isIgnored:            z.boolean().optional(),
  confidentialityLevel: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']).optional(),
  integrityLevel:       z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']).optional(),
  availabilityLevel:    z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']).optional(),
  hostname:             z.string().optional(),
  ipAddress:            z.string().optional(),
  macAddress:           z.string().optional(),
  operatingSystem:      z.string().optional(),
  osVersion:            z.string().optional(),
  link:                 z.string().url().optional().or(z.literal('')),
  purchaseCost:         z.coerce.number().optional(),
  annualCost:           z.coerce.number().optional(),
  licenseCost:          z.coerce.number().optional(),
  renewalDate:          z.string().optional(),
  nextReviewDate:       z.string().optional(),
  retirementDate:       z.string().optional(),
});

type EditValues = z.infer<typeof editSchema>;

// ── CIA Badge ──────────────────────────────────────────────────────────────

function CiaBadge({ value }: { value?: string }) {
  if (!value) return <span className="text-muted-foreground text-sm">Not set</span>;
  const colors: Record<string, string> = {
    LOW:      'bg-green-100 text-green-800 dark:bg-green-900/30',
    MEDIUM:   'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30',
    HIGH:     'bg-orange-100 text-orange-800 dark:bg-orange-900/30',
    CRITICAL: 'bg-red-100 text-red-800 dark:bg-red-900/30',
  };
  return (
    <span className={cn('inline-flex rounded-full px-2 py-0.5 text-xs font-medium', colors[value] ?? 'bg-muted')}>
      {value}
    </span>
  );
}

// ── Status Badge ───────────────────────────────────────────────────────────

function StatusBadge({ status }: { status: string }) {
  const colors: Record<string, string> = {
    ACTIVE:                 'bg-green-100 text-green-800',
    IN_SERVICE:             'bg-blue-100 text-blue-800',
    DRAFT:                  'bg-gray-100 text-gray-700',
    MAINTENANCE:            'bg-yellow-100 text-yellow-800',
    SUSPENDED:              'bg-orange-100 text-orange-800',
    DECOMMISSION_PLANNED:   'bg-pink-100 text-pink-800',
    RETIRED:                'bg-red-100 text-red-800',
    ARCHIVED:               'bg-slate-100 text-slate-600',
  };
  return (
    <span className={cn('inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold', colors[status] ?? 'bg-muted')}>
      {status.replace(/_/g, ' ')}
    </span>
  );
}

// ── Field row ──────────────────────────────────────────────────────────────

function Field({ label, value }: { label: string; value?: React.ReactNode }) {
  return (
    <div className="flex items-start gap-2 py-2.5 border-b border-border/50 last:border-0">
      <span className="w-36 flex-shrink-0 text-xs font-medium text-muted-foreground">{label}</span>
      <span className="flex-1 text-sm">{value ?? <span className="text-muted-foreground">—</span>}</span>
    </div>
  );
}

// ── CIA Select row (edit mode) ─────────────────────────────────────────────

const CIA_OPTS = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] as const;

function CiaSelect({ label, name, register, setValue, watch }: {
  label: string;
  name: keyof EditValues;
  register: any;
  setValue: any;
  watch: any;
}) {
  const val = watch(name);
  return (
    <div className="flex items-center gap-2 py-2.5 border-b border-border/50 last:border-0">
      <span className="w-36 text-xs font-medium text-muted-foreground">{label}</span>
      <Select value={val ?? ''} onValueChange={(v) => setValue(name, v || undefined)}>
        <SelectTrigger className="h-7 w-32 text-xs">
          <SelectValue placeholder="Not set" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="">Not set</SelectItem>
          {CIA_OPTS.map((o) => <SelectItem key={o} value={o}>{o}</SelectItem>)}
        </SelectContent>
      </Select>
    </div>
  );
}

// ── Controls tab ───────────────────────────────────────────────────────────

function ControlsTab({ assetId, tenantId }: { assetId: string; tenantId?: string }) {
  const { data: linkedControls = [], isLoading } = useAssetControls(assetId);
  const addControl = useAddAssetControl();
  const removeControl = useRemoveAssetControl();
  const { data: controlsPage } = useControls({ limit: 100 } as any);
  const allControls = (controlsPage as any)?.data ?? [];
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');

  const linkedIds = new Set(linkedControls.map((l: any) => l.control.id));
  const filterable = allControls.filter((c: any) =>
    !linkedIds.has(c.id) &&
    (c.title.toLowerCase().includes(search.toLowerCase()) ||
     c.code.toLowerCase().includes(search.toLowerCase())),
  );

  const handleAdd = async (controlId: string) => {
    try {
      await addControl.mutateAsync({ assetId, controlId });
      setOpen(false);
      toast({ title: 'Control linked' });
    } catch {
      toast({ title: 'Failed to link control', variant: 'destructive' });
    }
  };

  const handleRemove = async (controlId: string) => {
    try {
      await removeControl.mutateAsync({ assetId, controlId });
      toast({ title: 'Control unlinked' });
    } catch {
      toast({ title: 'Failed to unlink', variant: 'destructive' });
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">
          {linkedControls.length} control{linkedControls.length !== 1 ? 's' : ''} linked
        </p>
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild>
            <Button size="sm" variant="outline" className="h-7 gap-1">
              <Plus className="w-3 h-3" /> Link Control
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-72 p-2" align="end">
            <Input
              placeholder="Search controls…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="h-7 text-xs mb-2"
            />
            <div className="max-h-52 overflow-y-auto space-y-0.5">
              {filterable.length === 0 && (
                <p className="text-xs text-muted-foreground px-2 py-1">No controls to link</p>
              )}
              {filterable.map((c: any) => (
                <button
                  key={c.id}
                  className="w-full text-left px-2 py-1.5 rounded hover:bg-muted text-xs"
                  onClick={() => handleAdd(c.id)}
                >
                  <span className="font-mono text-primary">{c.code}</span>
                  <span className="ml-2 text-foreground">{c.title}</span>
                </button>
              ))}
            </div>
          </PopoverContent>
        </Popover>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-8">
          <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
        </div>
      ) : linkedControls.length === 0 ? (
        <div className="text-center py-8 text-sm text-muted-foreground">
          No controls linked yet. Link controls to build GRC traceability.
        </div>
      ) : (
        <div className="space-y-2">
          {linkedControls.map((l: any) => (
            <div
              key={l.id}
              className="flex items-start justify-between rounded-lg border border-border p-3 gap-2"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono text-xs text-primary">{l.control.code}</span>
                  <span className={cn(
                    'rounded-full px-1.5 py-0.5 text-[10px] font-medium',
                    l.control.status === 'ACTIVE' ? 'bg-green-100 text-green-800' : 'bg-muted text-muted-foreground',
                  )}>
                    {l.control.status}
                  </span>
                </div>
                <p className="text-sm font-medium mt-0.5 truncate">{l.control.title}</p>
                <p className="text-xs text-muted-foreground mt-0.5">{l.control.category}</p>
              </div>
              <button
                onClick={() => handleRemove(l.control.id)}
                className="text-muted-foreground hover:text-destructive flex-shrink-0 mt-0.5"
                title="Unlink"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ── Risks Tab ─────────────────────────────────────────────────────────────

const RISK_LEVEL_COLOR: Record<string, string> = {
  LOW:      'bg-green-100 text-green-800',
  MEDIUM:   'bg-yellow-100 text-yellow-800',
  HIGH:     'bg-orange-100 text-orange-800',
  CRITICAL: 'bg-red-100 text-red-800',
};

function RisksTab({ assetId }: { assetId: string }) {
  const { data, isLoading } = useAssetRisks(assetId);
  const addRisk = useAddAssetRisk();
  const removeRisk = useRemoveAssetRisk();
  const { data: risksPage } = useRisks({ limit: 100 } as any);
  const allRisks = (risksPage as any)?.data ?? [];
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');

  const risks: AssetLinkedRisk[] = (data as any)?.data ?? data ?? [];
  const linkedIds = new Set(risks.map((r) => r.risk.id));
  const filterable = allRisks.filter((r: any) =>
    !linkedIds.has(r.id) &&
    (r.title.toLowerCase().includes(search.toLowerCase()) ||
     r.code.toLowerCase().includes(search.toLowerCase())),
  );

  const handleAdd = async (riskId: string) => {
    try {
      await addRisk.mutateAsync({ assetId, riskId });
      setOpen(false);
      toast({ title: 'Risk linked' });
    } catch {
      toast({ title: 'Failed to link risk', variant: 'destructive' });
    }
  };

  const handleRemove = async (riskId: string) => {
    try {
      await removeRisk.mutateAsync({ assetId, riskId });
      toast({ title: 'Risk unlinked' });
    } catch {
      toast({ title: 'Failed to unlink risk', variant: 'destructive' });
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">
          {risks.length} risk{risks.length !== 1 ? 's' : ''} linked
        </p>
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild>
            <Button size="sm" variant="outline" className="h-7 gap-1">
              <Plus className="w-3 h-3" /> Link Risk
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-72 p-2" align="end">
            <Input
              placeholder="Search risks…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="h-7 text-xs mb-2"
            />
            <div className="max-h-52 overflow-y-auto space-y-0.5">
              {filterable.length === 0 && (
                <p className="text-xs text-muted-foreground px-2 py-1">No risks to link</p>
              )}
              {filterable.map((r: any) => (
                <button
                  key={r.id}
                  className="w-full text-left px-2 py-1.5 rounded hover:bg-muted text-xs"
                  onClick={() => handleAdd(r.id)}
                >
                  <span className="font-mono text-primary">{r.code}</span>
                  <span className="ml-2 text-foreground">{r.title}</span>
                </button>
              ))}
            </div>
          </PopoverContent>
        </Popover>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-8">
          <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
        </div>
      ) : risks.length === 0 ? (
        <div className="text-center py-8 text-sm text-muted-foreground">
          No risks linked yet. Link risks to track asset exposure.
        </div>
      ) : (
        <div className="space-y-2">
          {risks.map((r) => (
            <div key={r.id} className="flex items-start justify-between rounded-lg border border-border p-3 gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono text-xs text-primary">{r.risk.code}</span>
                  {r.risk.priority && (
                    <span className={cn('rounded-full px-1.5 py-0.5 text-[10px] font-medium', RISK_LEVEL_COLOR[r.risk.priority] ?? 'bg-muted')}>
                      {r.risk.priority}
                    </span>
                  )}
                </div>
                <p className="text-sm font-medium mt-0.5 truncate">{r.risk.title}</p>
                <p className="text-xs text-muted-foreground mt-0.5">{r.risk.status}</p>
              </div>
              <button
                onClick={() => handleRemove(r.risk.id)}
                className="text-muted-foreground hover:text-destructive flex-shrink-0 mt-0.5"
                title="Unlink"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ── Policies Tab ───────────────────────────────────────────────────────────

function PoliciesTab({ assetId }: { assetId: string }) {
  const { data, isLoading } = useAssetPolicies(assetId);
  const addPolicy = useAddAssetPolicy();
  const removePolicy = useRemoveAssetPolicy();
  const { data: allPoliciesRaw } = useLivePolicies({ limit: 100 });
  const allPolicies: any[] = Array.isArray(allPoliciesRaw) ? allPoliciesRaw : [];
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');

  const policies: AssetLinkedPolicy[] = (data as any)?.data ?? data ?? [];
  const linkedIds = new Set(policies.map((p) => p.policyId));
  const filterable = allPolicies.filter((p: any) =>
    !linkedIds.has(p.id) &&
    (p.title ?? '').toLowerCase().includes(search.toLowerCase()),
  );

  const handleAdd = async (policyId: string) => {
    try {
      await addPolicy.mutateAsync({ assetId, policyId });
      setOpen(false);
      toast({ title: 'Policy linked' });
    } catch {
      toast({ title: 'Failed to link policy', variant: 'destructive' });
    }
  };

  const handleRemove = async (policyId: string) => {
    try {
      await removePolicy.mutateAsync({ assetId, policyId });
      toast({ title: 'Policy unlinked' });
    } catch {
      toast({ title: 'Failed to unlink policy', variant: 'destructive' });
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">
          {policies.length} polic{policies.length !== 1 ? 'ies' : 'y'} linked
        </p>
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild>
            <Button size="sm" variant="outline" className="h-7 gap-1">
              <Plus className="w-3 h-3" /> Link Policy
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-72 p-2" align="end">
            <Input
              placeholder="Search policies…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="h-7 text-xs mb-2"
            />
            <div className="max-h-52 overflow-y-auto space-y-0.5">
              {filterable.length === 0 && (
                <p className="text-xs text-muted-foreground px-2 py-1">No policies to link</p>
              )}
              {filterable.map((p: any) => (
                <button
                  key={p.id}
                  className="w-full text-left px-2 py-1.5 rounded hover:bg-muted text-xs"
                  onClick={() => handleAdd(p.id)}
                >
                  <span className="text-foreground">{p.title}</span>
                  {p.version && <span className="ml-1.5 text-muted-foreground">v{p.version}</span>}
                </button>
              ))}
            </div>
          </PopoverContent>
        </Popover>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-8">
          <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
        </div>
      ) : policies.length === 0 ? (
        <div className="text-center py-8 text-sm text-muted-foreground">
          No policies linked yet. Link policies to establish compliance coverage.
        </div>
      ) : (
        <div className="space-y-2">
          {policies.map((p) => {
            const linked = p as AssetLinkedPolicy & { policy?: { title?: string; version?: string } };
            return (
              <div key={p.id} className="flex items-start justify-between rounded-lg border border-border p-3 gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-medium truncate">{linked.policy?.title ?? p.policyId}</p>
                  {linked.policy?.version && (
                    <p className="text-xs text-muted-foreground mt-0.5">v{linked.policy.version}</p>
                  )}
                </div>
                <button
                  onClick={() => handleRemove(p.policyId)}
                  className="text-muted-foreground hover:text-destructive flex-shrink-0 mt-0.5"
                  title="Unlink"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ── Relationships Tab ──────────────────────────────────────────────────────

const REL_TYPE_LABEL: Record<string, string> = {
  PARENT_OF:    'Parent Of',
  CHILD_OF:     'Child Of',
  DEPENDS_ON:   'Depends On',
  CONNECTED_TO: 'Connected To',
  HOSTED_ON:    'Hosted On',
  PROTECTS:     'Protects',
  USES:         'Uses',
  MANAGED_BY:   'Managed By',
};

function RelationshipsTab({ assetId }: { assetId: string }) {
  const { data, isLoading } = useAssetRelationships(assetId);
  const addRel = useAddAssetRelationship();
  const removeRel = useRemoveAssetRelationship();
  const { data: assetsPage } = useAssets({ limit: 100 } as any);
  const allAssets: Asset[] = assetsPage?.data ?? [];

  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [selectedAsset, setSelectedAsset] = useState<Asset | null>(null);
  const [relType, setRelType] = useState<AssetRelationshipType | ''>('');
  const [desc, setDesc] = useState('');

  const rels: AssetRelationship[] = (data as any)?.data ?? data ?? [];
  const linkedAssetIds = new Set(rels.map((r) => r.relatedAsset.id));

  const filterable = allAssets.filter((a) =>
    a.id !== assetId &&
    !linkedAssetIds.has(a.id) &&
    (a.resourceName.toLowerCase().includes(search.toLowerCase()) ||
     a.resourceId.toLowerCase().includes(search.toLowerCase())),
  );

  const handleOpenChange = (v: boolean) => {
    setOpen(v);
    if (!v) { setSearch(''); setSelectedAsset(null); setRelType(''); setDesc(''); }
  };

  const handleAdd = async () => {
    if (!selectedAsset || !relType) return;
    try {
      await addRel.mutateAsync({
        assetId,
        toAssetId: selectedAsset.id,
        relationshipType: relType as AssetRelationshipType,
        description: desc || undefined,
      });
      handleOpenChange(false);
      toast({ title: 'Relationship added' });
    } catch {
      toast({ title: 'Failed to add relationship', variant: 'destructive' });
    }
  };

  const handleRemove = async (relationshipId: string) => {
    try {
      await removeRel.mutateAsync({ assetId, relationshipId });
      toast({ title: 'Relationship removed' });
    } catch {
      toast({ title: 'Failed to remove relationship', variant: 'destructive' });
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">
          {rels.length} relationship{rels.length !== 1 ? 's' : ''}
        </p>
        <Popover open={open} onOpenChange={handleOpenChange}>
          <PopoverTrigger asChild>
            <Button size="sm" variant="outline" className="h-7 gap-1">
              <Plus className="w-3 h-3" /> Add Relationship
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-80 p-3" align="end">
            {!selectedAsset ? (
              <>
                <p className="text-xs font-medium text-muted-foreground mb-2">Select target asset</p>
                <Input
                  placeholder="Search assets…"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="h-7 text-xs mb-2"
                />
                <div className="max-h-48 overflow-y-auto space-y-0.5">
                  {filterable.length === 0 && (
                    <p className="text-xs text-muted-foreground px-2 py-1">No assets to link</p>
                  )}
                  {filterable.map((a) => (
                    <button
                      key={a.id}
                      className="w-full text-left px-2 py-1.5 rounded hover:bg-muted text-xs"
                      onClick={() => setSelectedAsset(a)}
                    >
                      <span className="font-mono text-primary">{a.resourceId}</span>
                      <span className="ml-2 text-foreground">{a.resourceName}</span>
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <>
                <div className="flex items-center gap-2 mb-3 pb-2 border-b border-border">
                  <button
                    onClick={() => setSelectedAsset(null)}
                    className="text-muted-foreground hover:text-foreground"
                    title="Back"
                  >
                    <ChevronDown className="w-3.5 h-3.5 -rotate-90" />
                  </button>
                  <p className="text-xs font-medium truncate flex-1">{selectedAsset.resourceName}</p>
                </div>
                <div className="space-y-2">
                  <Select value={relType} onValueChange={(v) => setRelType(v as AssetRelationshipType)}>
                    <SelectTrigger className="h-7 text-xs">
                      <SelectValue placeholder="Relationship type…" />
                    </SelectTrigger>
                    <SelectContent>
                      {Object.entries(REL_TYPE_LABEL).map(([k, v]) => (
                        <SelectItem key={k} value={k}>{v}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Input
                    placeholder="Description (optional)"
                    value={desc}
                    onChange={(e) => setDesc(e.target.value)}
                    className="h-7 text-xs"
                  />
                  <Button
                    size="sm"
                    className="w-full h-7"
                    disabled={!relType || addRel.isPending}
                    onClick={handleAdd}
                  >
                    {addRel.isPending && <Loader2 className="w-3 h-3 animate-spin mr-1" />}
                    Add Relationship
                  </Button>
                </div>
              </>
            )}
          </PopoverContent>
        </Popover>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-8">
          <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
        </div>
      ) : rels.length === 0 ? (
        <div className="text-center py-8 text-sm text-muted-foreground">
          No relationships defined for this asset.
        </div>
      ) : (
        <div className="space-y-2">
          {rels.map((r) => {
            const label = REL_TYPE_LABEL[r.relationshipType] ?? r.relationshipType;
            const dirLabel = r.direction === 'outbound' ? label : `← ${label}`;
            return (
              <div key={r.id} className="flex items-center gap-3 rounded-lg border border-border p-3">
                <LinkIcon className="h-4 w-4 text-muted-foreground shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium truncate">{r.relatedAsset.resourceName}</p>
                  <p className="text-xs text-muted-foreground">{dirLabel} · {r.relatedAsset.assetType.replace(/_/g, ' ')}</p>
                  {r.description && (
                    <p className="text-xs text-muted-foreground mt-0.5 truncate">{r.description}</p>
                  )}
                </div>
                <button
                  onClick={() => handleRemove(r.id)}
                  className="text-muted-foreground hover:text-destructive flex-shrink-0"
                  title="Remove"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ── Audit Log Tab ──────────────────────────────────────────────────────────

function AuditLogTab({ assetId }: { assetId: string }) {
  const [auditPage, setAuditPage] = useState(1);
  const { data, isLoading } = useAssetAuditLog(assetId, { page: auditPage, limit: 20 });
  const entries: AssetAuditLogEntry[] = (data as any)?.data ?? [];
  const total: number = (data as any)?.meta?.total ?? 0;
  const hasMore = auditPage * 20 < total;

  if (isLoading && auditPage === 1) return <div className="flex justify-center py-8"><Loader2 className="w-5 h-5 animate-spin text-muted-foreground" /></div>;
  if (!entries.length) return <div className="text-center py-8 text-sm text-muted-foreground">No audit log entries.</div>;

  return (
    <div className="space-y-2">
      {entries.map((e) => (
        <div key={e.id} className="rounded-lg border border-border p-3 bg-muted/10">
          <div className="flex items-center justify-between gap-2 mb-1">
            <span className="text-xs text-muted-foreground">{e.createdAt ? formatDate(e.createdAt) : '—'}</span>
            <Badge variant="outline" className="text-[10px] h-4">{e.action}</Badge>
          </div>
          <p className="text-sm font-medium">{e.actorEmail ?? e.actorId ?? 'System'}</p>
          {e.fieldName && (
            <p className="text-xs text-muted-foreground mt-0.5">
              <span className="font-mono">{e.fieldName}</span>
              {e.oldValue != null && <> · <span className="line-through">{String(e.oldValue)}</span></>}
              {e.newValue != null && <> → {String(e.newValue)}</>}
            </p>
          )}
        </div>
      ))}
      {hasMore && (
        <Button variant="outline" size="sm" className="w-full mt-2" onClick={() => setAuditPage((p) => p + 1)} disabled={isLoading}>
          Load more
        </Button>
      )}
    </div>
  );
}

// ── Main Drawer ────────────────────────────────────────────────────────────

interface AssetDetailDrawerProps {
  asset: Asset;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onEdit: (asset: Asset) => void;
  onDeleted?: () => void;
}

export function AssetDetailDrawer({ asset, open, onOpenChange, onEdit, onDeleted }: AssetDetailDrawerProps) {
  const [editing, setEditing] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);

  const updateAsset  = useUpdateAsset();
  const archiveAsset = useArchiveAsset();
  const restoreAsset = useRestoreAsset();
  const deleteAsset  = useDeleteAsset();

  const {
    register, handleSubmit, setValue, watch, reset,
    formState: { errors, isSubmitting },
  } = useForm<EditValues>({
    resolver: zodResolver(editSchema),
    values: asset ? {
      resourceName:         asset.resourceName,
      description:          asset.description,
      region:               asset.region,
      environment:          asset.environment,
      classification:       asset.classification,
      isCriticalData:       asset.isCriticalData,
      isMonitoringEnabled:  asset.isMonitoringEnabled,
      isIgnored:            asset.isIgnored,
      confidentialityLevel: asset.confidentialityLevel,
      integrityLevel:       asset.integrityLevel,
      availabilityLevel:    asset.availabilityLevel,
      hostname:             asset.hostname,
      ipAddress:            asset.ipAddress,
      macAddress:           asset.macAddress,
      operatingSystem:      asset.operatingSystem,
      osVersion:            asset.osVersion,
      link:                 asset.link,
      purchaseCost:         asset.purchaseCost,
      annualCost:           asset.annualCost,
      licenseCost:          asset.licenseCost,
      renewalDate:          asset.renewalDate ? new Date(asset.renewalDate).toISOString().slice(0, 10) : undefined,
      nextReviewDate:       asset.nextReviewDate ? new Date(asset.nextReviewDate).toISOString().slice(0, 10) : undefined,
      retirementDate:       asset.retirementDate ? new Date(asset.retirementDate).toISOString().slice(0, 10) : undefined,
    } : undefined,
  });

  const handleSave = handleSubmit(async (values) => {
    try {
      await updateAsset.mutateAsync({ id: asset.id, ...values });
      toast({ title: 'Asset updated' });
      setEditing(false);
    } catch (err: any) {
      toast({ title: 'Update failed', description: err.message, variant: 'destructive' });
    }
  });

  const handleArchive = async () => {
    try {
      await archiveAsset.mutateAsync({ id: asset.id });
      toast({ title: 'Asset archived' });
      onOpenChange(false);
    } catch (err: any) {
      toast({ title: 'Archive failed', description: err.message, variant: 'destructive' });
    }
  };

  const handleRestore = async () => {
    try {
      await restoreAsset.mutateAsync(asset.id);
      toast({ title: 'Asset restored' });
    } catch (err: any) {
      toast({ title: 'Restore failed', description: err.message, variant: 'destructive' });
    }
  };

  const handleDelete = async () => {
    try {
      await deleteAsset.mutateAsync(asset.id);
      toast({ title: 'Asset deleted' });
      setDeleteDialogOpen(false);
      onOpenChange(false);
      onDeleted?.();
    } catch (err: any) {
      toast({ title: 'Delete failed', description: err.message, variant: 'destructive' });
    }
  };

  const isArchived = asset.assetStatus === 'ARCHIVED';

  return (
    <Sheet open={open} onOpenChange={(v) => { onOpenChange(v); if (!v) setEditing(false); }}>
      <SheetContent side="right" className="w-full sm:max-w-xl p-0 flex flex-col">
        {/* ── Header ── */}
        <div className="px-6 py-4 border-b border-border flex-shrink-0">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <Badge variant="outline" className="text-xs font-mono">
                  {ASSET_TYPE_LABELS[asset.assetType]}
                </Badge>
                <StatusBadge status={asset.assetStatus} />
              </div>
              {editing ? (
                <Input
                  {...register('resourceName')}
                  className="mt-2 font-semibold text-base h-8"
                />
              ) : (
                <h2 className="text-lg font-semibold mt-1 truncate">{asset.resourceName}</h2>
              )}
              <p className="text-xs text-muted-foreground font-mono mt-0.5">{asset.resourceId}</p>
            </div>

            <div className="flex items-center gap-1 flex-shrink-0">
              {!editing && (
                <>
                  <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => onEdit(asset)} title="Edit in dialog">
                    <Edit className="w-3.5 h-3.5" />
                  </Button>
                </>
              )}
              {isArchived ? (
                <Button variant="ghost" size="icon" className="h-7 w-7" title="Restore" onClick={handleRestore}>
                  <RotateCcw className="w-3.5 h-3.5" />
                </Button>
              ) : (
                <Button variant="ghost" size="icon" className="h-7 w-7" title="Archive" onClick={handleArchive}>
                  <Archive className="w-3.5 h-3.5" />
                </Button>
              )}
              <Button
                variant="ghost" size="icon"
                className="h-7 w-7 text-destructive hover:text-destructive"
                title="Delete"
                onClick={() => setDeleteDialogOpen(true)}
              >
                <Trash2 className="w-3.5 h-3.5" />
              </Button>
            </div>
          </div>

          {editing && (
            <div className="flex gap-2 mt-3">
              <Button size="sm" className="h-7" onClick={handleSave} disabled={isSubmitting}>
                {isSubmitting ? <Loader2 className="w-3 h-3 animate-spin mr-1" /> : <Check className="w-3 h-3 mr-1" />}
                Save
              </Button>
              <Button size="sm" variant="outline" className="h-7" onClick={() => { reset(); setEditing(false); }}>
                Cancel
              </Button>
            </div>
          )}
        </div>

        {/* ── Tabs ── */}
        <div className="flex-1 overflow-y-auto">
          <Tabs defaultValue="overview" className="h-full flex flex-col">
            <div className="mx-6 mt-3 flex-shrink-0 overflow-x-auto pb-px">
              <TabsList className="inline-flex w-max h-8 bg-muted/50 gap-0.5">
                <TabsTrigger value="overview"       className="text-xs h-7">Overview</TabsTrigger>
                <TabsTrigger value="security"       className="text-xs h-7">Security</TabsTrigger>
                <TabsTrigger value="technical"      className="text-xs h-7">Technical</TabsTrigger>
                <TabsTrigger value="financial"      className="text-xs h-7">Financial</TabsTrigger>
                <TabsTrigger value="controls"       className="text-xs h-7">Controls</TabsTrigger>
                <TabsTrigger value="risks"          className="text-xs h-7">Risks</TabsTrigger>
                <TabsTrigger value="policies"       className="text-xs h-7">Policies</TabsTrigger>
                <TabsTrigger value="relationships"  className="text-xs h-7">Links</TabsTrigger>
                <TabsTrigger value="audit"          className="text-xs h-7">Audit</TabsTrigger>
              </TabsList>
            </div>

            {/* ── Overview ── */}
            <TabsContent value="overview" className="flex-1 overflow-y-auto px-6 pb-6 mt-3 space-y-0">
              <Field label="Resource ID"   value={<span className="font-mono text-xs">{asset.resourceId}</span>} />
              <Field label="Source"        value={asset.source} />
              <Field label="Region"        value={editing
                ? <Input {...register('region')} className="h-7 text-xs" />
                : asset.region}
              />
              <Field label="Owner"         value={asset.owner ? `${asset.owner.firstName} ${asset.owner.lastName}` : undefined} />
              <Field label="Department"    value={asset.department} />
              <Field label="Environment"   value={editing
                ? (
                  <Select value={watch('environment') ?? ''} onValueChange={(v) => setValue('environment', (v || undefined) as any)}>
                    <SelectTrigger className="h-7 text-xs"><SelectValue placeholder="Select" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="">Not set</SelectItem>
                      <SelectItem value="DEVELOPMENT">Development</SelectItem>
                      <SelectItem value="TEST">Test</SelectItem>
                      <SelectItem value="UAT">UAT</SelectItem>
                      <SelectItem value="PRODUCTION">Production</SelectItem>
                    </SelectContent>
                  </Select>
                )
                : asset.environment?.replace(/_/g, ' ') }
              />
              <Field label="Description"   value={editing
                ? <textarea {...register('description')} rows={3} className="w-full rounded border border-input bg-background px-2 py-1 text-xs resize-none" />
                : asset.description}
              />
              <Field label="Linked Risk"   value={asset.linkedRisk
                ? <Badge variant="outline" className="text-xs">{asset.linkedRisk.title}</Badge>
                : undefined}
              />
              <Field label="Tags"          value={asset.tags?.length
                ? asset.tags.map((t) => (
                    <Badge key={t} variant="secondary" className="mr-1 text-xs">{t}</Badge>
                  ))
                : undefined}
              />
              <Field label="Monitoring"    value={asset.isMonitoringEnabled
                ? <span className="text-green-700 text-xs">Enabled</span>
                : <span className="text-muted-foreground text-xs">Disabled</span>}
              />
              <Field label="Ignored"       value={asset.isIgnored ? 'Yes' : 'No'} />
              <Field label="Created"       value={asset.createdAt ? formatDate(asset.createdAt) : undefined} />
              <Field label="Updated"       value={asset.updatedAt ? formatDate(asset.updatedAt) : undefined} />
            </TabsContent>

            {/* ── Security ── */}
            <TabsContent value="security" className="flex-1 overflow-y-auto px-6 pb-6 mt-3 space-y-0">
              <Field label="Classification" value={editing
                ? (
                  <Select value={watch('classification') ?? ''} onValueChange={(v) => setValue('classification', v as AssetClassification || undefined)}>
                    <SelectTrigger className="h-7 text-xs w-44"><SelectValue placeholder="Select" /></SelectTrigger>
                    <SelectContent>
                      {['PUBLIC','INTERNAL','CONFIDENTIAL','RESTRICTED','HIGHLY_RESTRICTED'].map((c) => (
                        <SelectItem key={c} value={c}>{c.replace(/_/g, ' ')}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )
                : <span className="text-sm">{asset.classification?.replace(/_/g, ' ')}</span>}
              />
              <Field label="Critical Data" value={editing
                ? (
                  <label className="flex items-center gap-2 cursor-pointer">
                    <Checkbox
                      checked={watch('isCriticalData') ?? false}
                      onCheckedChange={(v) => setValue('isCriticalData', Boolean(v))}
                    />
                    <span className="text-xs">This asset contains critical data</span>
                  </label>
                )
                : (asset.isCriticalData
                    ? <span className="text-destructive text-sm font-medium">Yes</span>
                    : <span className="text-muted-foreground text-sm">No</span>)}
              />

              <div className="mt-4 mb-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">CIA Ratings</p>
              </div>

              {editing ? (
                <>
                  <CiaSelect label="Confidentiality" name="confidentialityLevel" register={register} setValue={setValue} watch={watch} />
                  <CiaSelect label="Integrity"       name="integrityLevel"       register={register} setValue={setValue} watch={watch} />
                  <CiaSelect label="Availability"    name="availabilityLevel"    register={register} setValue={setValue} watch={watch} />
                </>
              ) : (
                <>
                  <Field label="Confidentiality" value={<CiaBadge value={asset.confidentialityLevel} />} />
                  <Field label="Integrity"       value={<CiaBadge value={asset.integrityLevel} />} />
                  <Field label="Availability"    value={<CiaBadge value={asset.availabilityLevel} />} />
                </>
              )}
            </TabsContent>

            {/* ── Technical ── */}
            <TabsContent value="technical" className="flex-1 overflow-y-auto px-6 pb-6 mt-3 space-y-0">
              {editing ? (
                <>
                  <Field label="Hostname"  value={<Input {...register('hostname')} className="h-7 text-xs" />} />
                  <Field label="IP Address" value={<Input {...register('ipAddress')} className="h-7 text-xs" />} />
                  <Field label="MAC Address" value={<Input {...register('macAddress')} className="h-7 text-xs" />} />
                  <Field label="OS" value={<Input {...register('operatingSystem')} className="h-7 text-xs" />} />
                  <Field label="OS Version" value={<Input {...register('osVersion')} className="h-7 text-xs" />} />
                  <Field label="Link / URL" value={<Input {...register('link')} className="h-7 text-xs" />} />
                </>
              ) : (
                <>
                  <Field label="Hostname"    value={asset.hostname} />
                  <Field label="IP Address"  value={asset.ipAddress} />
                  <Field label="MAC Address" value={asset.macAddress} />
                  <Field label="OS"          value={asset.operatingSystem} />
                  <Field label="OS Version"  value={asset.osVersion} />
                  <Field label="Resource Type" value={asset.resourceType} />
                  <Field label="Serial #"    value={asset.serialNumber} />
                  <Field label="Link"        value={asset.link
                    ? <a href={asset.link} target="_blank" rel="noopener noreferrer" className="text-primary underline text-xs">{asset.link}</a>
                    : undefined}
                  />
                </>
              )}
            </TabsContent>

            {/* ── Financial ── */}
            <TabsContent value="financial" className="flex-1 overflow-y-auto px-6 pb-6 mt-3 space-y-0">
              {editing ? (
                <>
                  <Field label="Purchase Cost"  value={<Input type="number" {...register('purchaseCost')} className="h-7 text-xs w-40" />} />
                  <Field label="Annual Cost"    value={<Input type="number" {...register('annualCost')} className="h-7 text-xs w-40" />} />
                  <Field label="License Cost"   value={<Input type="number" {...register('licenseCost')} className="h-7 text-xs w-40" />} />
                  <Field label="Renewal Date"   value={<Input type="date" {...register('renewalDate')} className="h-7 text-xs w-40" />} />
                  <Field label="Next Review"    value={<Input type="date" {...register('nextReviewDate')} className="h-7 text-xs w-40" />} />
                  <Field label="Retirement Date" value={<Input type="date" {...register('retirementDate')} className="h-7 text-xs w-40" />} />
                </>
              ) : (
                <>
                  <Field label="Purchase Cost"  value={asset.purchaseCost != null ? `$${asset.purchaseCost.toLocaleString()}` : undefined} />
                  <Field label="Annual Cost"    value={asset.annualCost != null ? `$${asset.annualCost.toLocaleString()}` : undefined} />
                  <Field label="License Cost"   value={asset.licenseCost != null ? `$${asset.licenseCost.toLocaleString()}` : undefined} />
                  <Field label="Acquisition"    value={asset.acquisitionDate ? formatDate(asset.acquisitionDate) : undefined} />
                  <Field label="Go-Live Date"   value={asset.goLiveDate ? formatDate(asset.goLiveDate) : undefined} />
                  <Field label="Last Review"    value={asset.lastReviewDate ? formatDate(asset.lastReviewDate) : undefined} />
                  <Field label="Next Review"    value={asset.nextReviewDate
                    ? <span className={cn(
                        'text-sm',
                        new Date(asset.nextReviewDate) < new Date() ? 'text-destructive font-medium' : '',
                      )}>{formatDate(asset.nextReviewDate)}</span>
                    : undefined}
                  />
                  <Field label="Renewal Date"   value={asset.renewalDate ? formatDate(asset.renewalDate) : undefined} />
                  <Field label="Retirement"     value={asset.retirementDate ? formatDate(asset.retirementDate) : undefined} />
                </>
              )}
            </TabsContent>

            {/* ── Controls ── */}
            <TabsContent value="controls" className="flex-1 overflow-y-auto px-6 pb-6 mt-3">
              <ControlsTab assetId={asset.id} />
            </TabsContent>

            {/* ── Risks ── */}
            <TabsContent value="risks" className="flex-1 overflow-y-auto px-6 pb-6 mt-3">
              <RisksTab assetId={asset.id} />
            </TabsContent>

            {/* ── Policies ── */}
            <TabsContent value="policies" className="flex-1 overflow-y-auto px-6 pb-6 mt-3">
              <PoliciesTab assetId={asset.id} />
            </TabsContent>

            {/* ── Relationships ── */}
            <TabsContent value="relationships" className="flex-1 overflow-y-auto px-6 pb-6 mt-3">
              <RelationshipsTab assetId={asset.id} />
            </TabsContent>

            {/* ── Audit Log ── */}
            <TabsContent value="audit" className="flex-1 overflow-y-auto px-6 pb-6 mt-3">
              <AuditLogTab assetId={asset.id} />
            </TabsContent>
          </Tabs>
        </div>
      </SheetContent>

      <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Asset</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete <strong>{asset.resourceName}</strong>?
              This is a soft-delete and can be recovered by an administrator.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={handleDelete}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Sheet>
  );
}
