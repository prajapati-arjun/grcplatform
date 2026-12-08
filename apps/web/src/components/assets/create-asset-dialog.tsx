'use client';

import { useState } from 'react';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { Textarea } from '@/components/ui/textarea';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { toast } from '@/components/ui/use-toast';
import { useCreateAsset, useAssetSources } from '@/hooks/api';
import { UserPicker } from '@/components/assets/user-picker';
import { TagsInput } from '@/components/assets/tags-input';
import type { AssetType, AssetEnvironment, AccountIdentityType, AssetClassification, CIARating } from '@/types/api';

// ── Schema ────────────────────────────────────────────────────

const schema = z.object({
  // Basic
  resourceId:           z.string().min(1, 'Required').max(500),
  resourceName:         z.string().min(1, 'Required').max(500),
  assetStatus:          z.string().optional(),
  source:               z.string().optional(),
  description:          z.string().max(2000).optional(),
  link:                 z.string().url('Must be a valid URL').optional().or(z.literal('')),
  resourceType:         z.string().optional(),
  serialNumber:         z.string().optional(),
  region:               z.string().optional(),
  environment:          z.string().optional(),
  classification:       z.string().optional(),
  // Ownership
  ownerId:              z.string().optional(),
  department:           z.string().optional(),
  costCenter:           z.string().optional(),
  projectName:          z.string().optional(),
  businessProcess:      z.string().optional(),
  criticalService:      z.string().optional(),
  accountIdentityType:  z.string().optional(),
  // Vendor
  vendorName:           z.string().optional(),
  supplierName:         z.string().optional(),
  mspName:              z.string().optional(),
  // CIA
  confidentialityLevel: z.string().optional(),
  integrityLevel:       z.string().optional(),
  availabilityLevel:    z.string().optional(),
  isCriticalData:       z.boolean().optional(),
  isMonitoringEnabled:  z.boolean().optional(),
  tags:                 z.array(z.string()).optional(),
  // Technical
  hostname:             z.string().optional(),
  ipAddress:            z.string().optional(),
  macAddress:           z.string().optional(),
  operatingSystem:      z.string().optional(),
  osVersion:            z.string().optional(),
  databaseName:         z.string().optional(),
  cloudProvider:        z.string().optional(),
  location:             z.string().optional(),
  // Financial
  purchaseCost:         z.number().min(0).optional(),
  annualCost:           z.number().min(0).optional(),
  licenseCost:          z.number().min(0).optional(),
  renewalDate:          z.string().optional(),
  acquisitionDate:      z.string().optional(),
  goLiveDate:           z.string().optional(),
  nextReviewDate:       z.string().optional(),
  retirementDate:       z.string().optional(),
});

type FormValues = z.infer<typeof schema>;

interface CreateAssetDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  assetType: AssetType;
  assetTypeLabel: string;
}

const CIA_OPTIONS = [
  { value: 'LOW',      label: 'Low' },
  { value: 'MEDIUM',   label: 'Medium' },
  { value: 'HIGH',     label: 'High' },
  { value: 'CRITICAL', label: 'Critical' },
];

const CLASSIFICATION_OPTIONS = [
  { value: 'PUBLIC',            label: 'Public' },
  { value: 'INTERNAL',          label: 'Internal' },
  { value: 'CONFIDENTIAL',      label: 'Confidential' },
  { value: 'RESTRICTED',        label: 'Restricted' },
  { value: 'HIGHLY_RESTRICTED', label: 'Highly Restricted' },
];

export function CreateAssetDialog({
  open,
  onOpenChange,
  assetType,
  assetTypeLabel,
}: CreateAssetDialogProps) {
  const { data: sources = [] } = useAssetSources();
  const createAsset = useCreateAsset();

  const { register, handleSubmit, control, watch, reset, formState: { errors, isSubmitting } } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      accountIdentityType: 'EXTERNAL_CONTRACTOR',
      isCriticalData: false,
      isMonitoringEnabled: true,
      classification: 'INTERNAL',
    },
  });

  const isCodeRepo     = assetType === 'CODE_REPO';
  const isMobileDevice = assetType === 'MOBILE_DEVICE';

  const onSubmit = async (values: FormValues) => {
    try {
      await createAsset.mutateAsync({
        resourceId:           values.resourceId,
        resourceName:         values.resourceName,
        assetType,
        assetStatus:          values.assetStatus as any,
        source:               values.source,
        region:               values.region,
        description:          values.description,
        link:                 values.link || undefined,
        resourceType:         values.resourceType,
        serialNumber:         values.serialNumber,
        environment:          values.environment as AssetEnvironment | undefined,
        classification:       values.classification as AssetClassification | undefined,
        accountIdentityType:  values.accountIdentityType as AccountIdentityType | undefined,
        ownerId:              values.ownerId || undefined,
        department:           values.department,
        costCenter:           values.costCenter,
        projectName:          values.projectName,
        businessProcess:      values.businessProcess,
        criticalService:      values.criticalService,
        vendorName:           values.vendorName,
        supplierName:         values.supplierName,
        mspName:              values.mspName,
        confidentialityLevel: values.confidentialityLevel as CIARating | undefined,
        integrityLevel:       values.integrityLevel as CIARating | undefined,
        availabilityLevel:    values.availabilityLevel as CIARating | undefined,
        isCriticalData:       values.isCriticalData,
        isMonitoringEnabled:  values.isMonitoringEnabled,
        tags:                 values.tags ?? [],
        hostname:             values.hostname,
        ipAddress:            values.ipAddress,
        macAddress:           values.macAddress,
        operatingSystem:      values.operatingSystem,
        osVersion:            values.osVersion,
        databaseName:         values.databaseName,
        cloudProvider:        values.cloudProvider,
        location:             values.location,
        purchaseCost:         values.purchaseCost,
        annualCost:           values.annualCost,
        licenseCost:          values.licenseCost,
        renewalDate:          values.renewalDate,
        acquisitionDate:      values.acquisitionDate,
        goLiveDate:           values.goLiveDate,
        nextReviewDate:       values.nextReviewDate,
        retirementDate:       values.retirementDate,
      } as any);
      toast({ title: 'Asset created', description: `${values.resourceName} has been added.` });
      reset();
      onOpenChange(false);
    } catch (err: any) {
      toast({
        title: 'Failed to create asset',
        description: err?.response?.data?.message ?? err.message,
        variant: 'destructive',
      });
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Add {assetTypeLabel}</DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit(onSubmit)} className="mt-2">
          <Tabs defaultValue="basic" className="space-y-4">
            <TabsList className="grid grid-cols-4 h-8">
              <TabsTrigger value="basic" className="text-xs">Basic</TabsTrigger>
              <TabsTrigger value="ownership" className="text-xs">Ownership</TabsTrigger>
              <TabsTrigger value="technical" className="text-xs">Technical</TabsTrigger>
              <TabsTrigger value="financial" className="text-xs">Financial</TabsTrigger>
            </TabsList>

            {/* ── Basic Tab ── */}
            <TabsContent value="basic" className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="resourceId">Resource ID <span className="text-destructive">*</span></Label>
                  <Input id="resourceId" placeholder="e.g. i-abc123" {...register('resourceId')} className={errors.resourceId ? 'border-destructive' : ''} />
                  {errors.resourceId && <p className="text-xs text-destructive">{errors.resourceId.message}</p>}
                </div>
                <div className="space-y-1">
                  <Label htmlFor="resourceName">Resource Name <span className="text-destructive">*</span></Label>
                  <Input id="resourceName" placeholder="e.g. prod-web-01" {...register('resourceName')} className={errors.resourceName ? 'border-destructive' : ''} />
                  {errors.resourceName && <p className="text-xs text-destructive">{errors.resourceName.message}</p>}
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className="space-y-1">
                  <Label>Source</Label>
                  <Controller
                    name="source"
                    control={control}
                    render={({ field }) => (
                      <Select onValueChange={field.onChange} value={field.value}>
                        <SelectTrigger><SelectValue placeholder="Select source" /></SelectTrigger>
                        <SelectContent>
                          {sources.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                          {isCodeRepo && <><SelectItem value="GitHub">GitHub</SelectItem><SelectItem value="GitLab">GitLab</SelectItem></>}
                        </SelectContent>
                      </Select>
                    )}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="region">Region</Label>
                  <Input id="region" placeholder="e.g. us-east-1" {...register('region')} />
                </div>
                <div className="space-y-1">
                  <Label>Environment</Label>
                  <Controller
                    name="environment"
                    control={control}
                    render={({ field }) => (
                      <Select onValueChange={field.onChange} value={field.value}>
                        <SelectTrigger><SelectValue placeholder="Select environment" /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="DEVELOPMENT">Development</SelectItem>
                          <SelectItem value="TEST">Test</SelectItem>
                          <SelectItem value="UAT">UAT</SelectItem>
                          <SelectItem value="PRODUCTION">Production</SelectItem>
                        </SelectContent>
                      </Select>
                    )}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label>Classification</Label>
                  <Controller
                    name="classification"
                    control={control}
                    render={({ field }) => (
                      <Select onValueChange={field.onChange} value={field.value}>
                        <SelectTrigger><SelectValue placeholder="Select classification" /></SelectTrigger>
                        <SelectContent>
                          {CLASSIFICATION_OPTIONS.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    )}
                  />
                </div>
                <div className="space-y-1">
                  <Label>Status</Label>
                  <Controller
                    name="assetStatus"
                    control={control}
                    render={({ field }) => (
                      <Select onValueChange={field.onChange} value={field.value}>
                        <SelectTrigger><SelectValue placeholder="Active (default)" /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="DRAFT">Draft</SelectItem>
                          <SelectItem value="ACTIVE">Active</SelectItem>
                          <SelectItem value="IN_SERVICE">In Service</SelectItem>
                        </SelectContent>
                      </Select>
                    )}
                  />
                </div>
              </div>

              {/* CIA Ratings */}
              <div className="grid grid-cols-3 gap-3">
                {(['confidentialityLevel', 'integrityLevel', 'availabilityLevel'] as const).map((field, idx) => (
                  <div key={field} className="space-y-1">
                    <Label>{['Confidentiality', 'Integrity', 'Availability'][idx]}</Label>
                    <Controller
                      name={field}
                      control={control}
                      render={({ field: f }) => (
                        <Select onValueChange={f.onChange} value={f.value}>
                          <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
                          <SelectContent>
                            {CIA_OPTIONS.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
                          </SelectContent>
                        </Select>
                      )}
                    />
                  </div>
                ))}
              </div>

              <div className="flex items-center gap-6">
                <Controller
                  name="isCriticalData"
                  control={control}
                  render={({ field }) => (
                    <label className="flex items-center gap-2 cursor-pointer">
                      <Checkbox
                        checked={!!field.value}
                        onCheckedChange={(v) => field.onChange(Boolean(v))}
                      />
                      <span className="text-sm">Critical Data</span>
                    </label>
                  )}
                />
                <Controller
                  name="isMonitoringEnabled"
                  control={control}
                  render={({ field }) => (
                    <label className="flex items-center gap-2 cursor-pointer">
                      <Checkbox
                        checked={!!field.value}
                        onCheckedChange={(v) => field.onChange(Boolean(v))}
                      />
                      <span className="text-sm">Monitoring Enabled</span>
                    </label>
                  )}
                />
              </div>

              {isCodeRepo && (
                <div className="space-y-1">
                  <Label htmlFor="link">Repository URL</Label>
                  <Input id="link" placeholder="https://github.com/org/repo" {...register('link')} />
                  {errors.link && <p className="text-xs text-destructive">{errors.link.message}</p>}
                </div>
              )}

              <div className="space-y-1">
                <Label htmlFor="description">Description</Label>
                <Textarea
                  id="description"
                  rows={3}
                  placeholder="Describe this asset…"
                  maxLength={2000}
                  className="resize-none text-sm"
                  {...register('description')}
                />
              </div>

              <div className="space-y-1">
                <Label>Tags</Label>
                <Controller
                  name="tags"
                  control={control}
                  render={({ field }) => (
                    <TagsInput
                      value={field.value ?? []}
                      onChange={field.onChange}
                      placeholder="Type a tag and press Enter…"
                    />
                  )}
                />
                <p className="text-xs text-muted-foreground">Press Enter or comma to add a tag</p>
              </div>

              {isMobileDevice && (
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label htmlFor="resourceType">Resource Type</Label>
                    <Input id="resourceType" placeholder="e.g. Device" {...register('resourceType')} />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="serialNumber">Serial Number</Label>
                    <Input id="serialNumber" placeholder="Enter serial number" {...register('serialNumber')} />
                  </div>
                </div>
              )}
            </TabsContent>

            {/* ── Ownership Tab ── */}
            <TabsContent value="ownership" className="space-y-3">
              <div className="space-y-1">
                <Label>Owner</Label>
                <Controller
                  name="ownerId"
                  control={control}
                  render={({ field }) => (
                    <UserPicker value={field.value} onChange={field.onChange} />
                  )}
                />
              </div>

              <div className="space-y-1.5">
                <Label>Account Identity Type</Label>
                <div className="flex flex-wrap gap-3">
                  {(['ASSIGN_EMPLOYEE', 'NON_PERSONNEL', 'EXTERNAL_CONTRACTOR'] as const).map((type) => (
                    <label key={type} className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="radio"
                        value={type}
                        {...register('accountIdentityType')}
                        className="accent-primary w-4 h-4"
                      />
                      <span className="text-sm">
                        {type === 'ASSIGN_EMPLOYEE' ? 'Assign Employee' : type === 'NON_PERSONNEL' ? 'Non Personnel' : 'External Contractor'}
                      </span>
                    </label>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="department">Department</Label>
                  <Input id="department" placeholder="e.g. Engineering" {...register('department')} />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="costCenter">Cost Center</Label>
                  <Input id="costCenter" placeholder="e.g. CC-1042" {...register('costCenter')} />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="projectName">Project</Label>
                  <Input id="projectName" placeholder="e.g. Project Horizon" {...register('projectName')} />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="criticalService">Critical Service</Label>
                  <Input id="criticalService" placeholder="e.g. Online Banking" {...register('criticalService')} />
                </div>
              </div>

              <div className="space-y-1">
                <Label htmlFor="businessProcess">Business Process</Label>
                <Input id="businessProcess" placeholder="e.g. Customer Portal" {...register('businessProcess')} />
              </div>

              <div className="pt-2 border-t border-border">
                <p className="text-xs text-muted-foreground mb-2 font-medium">VENDOR INFORMATION</p>
                <div className="grid grid-cols-3 gap-3">
                  <div className="space-y-1">
                    <Label htmlFor="vendorName">Vendor</Label>
                    <Input id="vendorName" placeholder="e.g. Microsoft" {...register('vendorName')} />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="supplierName">Supplier</Label>
                    <Input id="supplierName" placeholder="e.g. Ingram Micro" {...register('supplierName')} />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="mspName">MSP</Label>
                    <Input id="mspName" placeholder="e.g. Accenture" {...register('mspName')} />
                  </div>
                </div>
              </div>
            </TabsContent>

            {/* ── Technical Tab ── */}
            <TabsContent value="technical" className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="hostname">Hostname</Label>
                  <Input id="hostname" placeholder="e.g. prod-web-01.internal" {...register('hostname')} />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="ipAddress">IP Address</Label>
                  <Input id="ipAddress" placeholder="e.g. 10.0.0.42" {...register('ipAddress')} />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="macAddress">MAC Address</Label>
                  <Input id="macAddress" placeholder="e.g. 00:1A:2B:3C:4D:5E" {...register('macAddress')} />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="operatingSystem">Operating System</Label>
                  <Input id="operatingSystem" placeholder="e.g. Amazon Linux 2" {...register('operatingSystem')} />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="osVersion">OS Version</Label>
                  <Input id="osVersion" placeholder="e.g. 5.10.68" {...register('osVersion')} />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="databaseName">Database</Label>
                  <Input id="databaseName" placeholder="e.g. PostgreSQL 14" {...register('databaseName')} />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="cloudProvider">Cloud Provider</Label>
                  <Input id="cloudProvider" placeholder="e.g. AWS" {...register('cloudProvider')} />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="location">Location / Data Center</Label>
                  <Input id="location" placeholder="e.g. DC-MUMBAI-01" {...register('location')} />
                </div>
              </div>
            </TabsContent>

            {/* ── Financial Tab ── */}
            <TabsContent value="financial" className="space-y-3">
              <div className="grid grid-cols-3 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="purchaseCost">Purchase Cost</Label>
                  <Input id="purchaseCost" type="number" min={0} placeholder="0.00" {...register('purchaseCost', { valueAsNumber: true })} />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="annualCost">Annual Cost</Label>
                  <Input id="annualCost" type="number" min={0} placeholder="0.00" {...register('annualCost', { valueAsNumber: true })} />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="licenseCost">License Cost</Label>
                  <Input id="licenseCost" type="number" min={0} placeholder="0.00" {...register('licenseCost', { valueAsNumber: true })} />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="acquisitionDate">Acquisition Date</Label>
                  <Input id="acquisitionDate" type="date" {...register('acquisitionDate')} />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="goLiveDate">Go Live Date</Label>
                  <Input id="goLiveDate" type="date" {...register('goLiveDate')} />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="renewalDate">Renewal Date</Label>
                  <Input id="renewalDate" type="date" {...register('renewalDate')} />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="nextReviewDate">Next Review Date</Label>
                  <Input id="nextReviewDate" type="date" {...register('nextReviewDate')} />
                </div>
              </div>

              <div className="space-y-1">
                <Label htmlFor="retirementDate">Retirement Date</Label>
                <Input id="retirementDate" type="date" {...register('retirementDate')} className="w-full" />
              </div>
            </TabsContent>
          </Tabs>

          <div className="flex justify-end gap-2 pt-4 border-t border-border mt-4">
            <Button type="button" variant="outline" onClick={() => { reset(); onOpenChange(false); }}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting || createAsset.isPending}>
              {isSubmitting || createAsset.isPending ? 'Creating…' : 'Create Asset'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
