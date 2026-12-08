'use client';

import { useEffect } from 'react';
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
import { useUpdateAsset } from '@/hooks/api';
import { UserPicker } from '@/components/assets/user-picker';
import { TagsInput } from '@/components/assets/tags-input';
import type { Asset } from '@/types/api';

// ── Schema ────────────────────────────────────────────────────

const schema = z.object({
  resourceName:         z.string().min(1, 'Required').max(500),
  description:          z.string().max(2000).optional(),
  link:                 z.string().url('Must be a valid URL').optional().or(z.literal('')),
  assetStatus:          z.string().optional(),
  region:               z.string().optional(),
  environment:          z.string().optional(),
  classification:       z.string().optional(),
  resourceType:         z.string().optional(),
  serialNumber:         z.string().optional(),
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
  // Financial / Dates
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

interface EditAssetDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  asset: Asset;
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

const STATUS_OPTIONS = [
  { value: 'DRAFT',                label: 'Draft' },
  { value: 'ACTIVE',               label: 'Active' },
  { value: 'IN_SERVICE',           label: 'In Service' },
  { value: 'MAINTENANCE',          label: 'Maintenance' },
  { value: 'SUSPENDED',            label: 'Suspended' },
  { value: 'DECOMMISSION_PLANNED', label: 'Decommission Planned' },
  { value: 'RETIRED',              label: 'Retired' },
  { value: 'ARCHIVED',             label: 'Archived' },
];

function toDateInputValue(val?: string | null): string {
  if (!val) return '';
  return val.slice(0, 10);
}

export function EditAssetDialog({ open, onOpenChange, asset }: EditAssetDialogProps) {
  const updateAsset = useUpdateAsset();

  const { register, handleSubmit, control, reset, formState: { errors, isDirty, isSubmitting } } = useForm<FormValues>({
    resolver: zodResolver(schema),
  });

  useEffect(() => {
    if (asset) {
      reset({
        resourceName:         asset.resourceName ?? '',
        description:          asset.description ?? '',
        link:                 asset.link ?? '',
        assetStatus:          asset.assetStatus ?? '',
        region:               asset.region ?? '',
        environment:          asset.environment ?? '',
        classification:       asset.classification ?? '',
        resourceType:         asset.resourceType ?? '',
        serialNumber:         asset.serialNumber ?? '',
        ownerId:              asset.ownerId || undefined,
        department:           asset.department ?? '',
        costCenter:           asset.costCenter ?? '',
        projectName:          asset.projectName ?? '',
        businessProcess:      asset.businessProcess ?? '',
        criticalService:      asset.criticalService ?? '',
        accountIdentityType:  asset.accountIdentityType ?? '',
        vendorName:           asset.vendorName ?? '',
        supplierName:         asset.supplierName ?? '',
        mspName:              asset.mspName ?? '',
        confidentialityLevel: asset.confidentialityLevel ?? '',
        integrityLevel:       asset.integrityLevel ?? '',
        availabilityLevel:    asset.availabilityLevel ?? '',
        isCriticalData:       asset.isCriticalData ?? false,
        isMonitoringEnabled:  asset.isMonitoringEnabled ?? true,
        tags:                 asset.tags ?? [],
        hostname:             asset.hostname ?? '',
        ipAddress:            asset.ipAddress ?? '',
        macAddress:           asset.macAddress ?? '',
        operatingSystem:      asset.operatingSystem ?? '',
        osVersion:            asset.osVersion ?? '',
        databaseName:         asset.databaseName ?? '',
        cloudProvider:        asset.cloudProvider ?? '',
        location:             asset.location ?? '',
        purchaseCost:         asset.purchaseCost ?? undefined,
        annualCost:           asset.annualCost ?? undefined,
        licenseCost:          asset.licenseCost ?? undefined,
        renewalDate:          toDateInputValue(asset.renewalDate),
        acquisitionDate:      toDateInputValue(asset.acquisitionDate),
        goLiveDate:           toDateInputValue(asset.goLiveDate),
        nextReviewDate:       toDateInputValue(asset.nextReviewDate),
        retirementDate:       toDateInputValue(asset.retirementDate),
      });
    }
  }, [asset, reset]);

  const onSubmit = async (values: FormValues) => {
    try {
      await updateAsset.mutateAsync({
        id: asset.id,
        ...values,
        ownerId: values.ownerId || undefined,
        region:  values.region  || undefined,
        tags:    values.tags ?? [],
        link: values.link || undefined,
        purchaseCost:  values.purchaseCost  ?? undefined,
        annualCost:    values.annualCost    ?? undefined,
        licenseCost:   values.licenseCost   ?? undefined,
        renewalDate:   values.renewalDate   || undefined,
        acquisitionDate: values.acquisitionDate || undefined,
        goLiveDate:    values.goLiveDate    || undefined,
        nextReviewDate: values.nextReviewDate || undefined,
        retirementDate: values.retirementDate || undefined,
        confidentialityLevel: values.confidentialityLevel as any || undefined,
        integrityLevel:       values.integrityLevel as any || undefined,
        availabilityLevel:    values.availabilityLevel as any || undefined,
        classification:       values.classification as any || undefined,
        environment:          values.environment as any || undefined,
        assetStatus:          values.assetStatus as any || undefined,
        accountIdentityType:  values.accountIdentityType as any || undefined,
      } as any);
      toast({ title: 'Asset updated', description: `${values.resourceName} has been saved.` });
      onOpenChange(false);
    } catch (err: any) {
      toast({
        title: 'Failed to update asset',
        description: err?.response?.data?.message ?? err.message,
        variant: 'destructive',
      });
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Edit Asset — {asset.resourceName}</DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit(onSubmit)} className="mt-2">
          <Tabs defaultValue="basic" className="space-y-4">
            <TabsList className="grid grid-cols-4 h-8">
              <TabsTrigger value="basic"     className="text-xs">Basic</TabsTrigger>
              <TabsTrigger value="ownership" className="text-xs">Ownership</TabsTrigger>
              <TabsTrigger value="technical" className="text-xs">Technical</TabsTrigger>
              <TabsTrigger value="financial" className="text-xs">Financial</TabsTrigger>
            </TabsList>

            {/* ── Basic Tab ── */}
            <TabsContent value="basic" className="space-y-3">
              <div className="text-xs text-muted-foreground bg-muted/30 px-2 py-1 rounded">
                Resource ID: <span className="font-mono font-medium">{asset.resourceId}</span>
              </div>

              <div className="space-y-1">
                <Label htmlFor="resourceName">Resource Name <span className="text-destructive">*</span></Label>
                <Input id="resourceName" {...register('resourceName')} className={errors.resourceName ? 'border-destructive' : ''} />
                {errors.resourceName && <p className="text-xs text-destructive">{errors.resourceName.message}</p>}
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className="space-y-1">
                  <Label>Status</Label>
                  <Controller
                    name="assetStatus"
                    control={control}
                    render={({ field }) => (
                      <Select onValueChange={field.onChange} value={field.value}>
                        <SelectTrigger><SelectValue placeholder="Select status" /></SelectTrigger>
                        <SelectContent>
                          {STATUS_OPTIONS.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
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
                  <Label htmlFor="resourceType">Resource Type</Label>
                  <Input id="resourceType" placeholder="e.g. EC2, Application" {...register('resourceType')} />
                </div>
              </div>

              {/* CIA */}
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

              <div className="space-y-1">
                <Label htmlFor="link">Link / URL</Label>
                <Input id="link" placeholder="https://…" {...register('link')} />
                {errors.link && <p className="text-xs text-destructive">{errors.link.message}</p>}
              </div>

              <div className="space-y-1">
                <Label htmlFor="description">Description</Label>
                <Textarea
                  id="description"
                  rows={3}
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
                  <Input id="department" {...register('department')} />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="costCenter">Cost Center</Label>
                  <Input id="costCenter" {...register('costCenter')} />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="projectName">Project</Label>
                  <Input id="projectName" {...register('projectName')} />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="criticalService">Critical Service</Label>
                  <Input id="criticalService" {...register('criticalService')} />
                </div>
              </div>

              <div className="space-y-1">
                <Label htmlFor="businessProcess">Business Process</Label>
                <Input id="businessProcess" {...register('businessProcess')} />
              </div>

              <div className="pt-2 border-t border-border">
                <p className="text-xs text-muted-foreground mb-2 font-medium">VENDOR INFORMATION</p>
                <div className="grid grid-cols-3 gap-3">
                  <div className="space-y-1">
                    <Label htmlFor="vendorName">Vendor</Label>
                    <Input id="vendorName" {...register('vendorName')} />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="supplierName">Supplier</Label>
                    <Input id="supplierName" {...register('supplierName')} />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="mspName">MSP</Label>
                    <Input id="mspName" {...register('mspName')} />
                  </div>
                </div>
              </div>
            </TabsContent>

            {/* ── Technical Tab ── */}
            <TabsContent value="technical" className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="hostname">Hostname</Label>
                  <Input id="hostname" {...register('hostname')} />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="ipAddress">IP Address</Label>
                  <Input id="ipAddress" {...register('ipAddress')} />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="macAddress">MAC Address</Label>
                  <Input id="macAddress" {...register('macAddress')} />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="operatingSystem">Operating System</Label>
                  <Input id="operatingSystem" {...register('operatingSystem')} />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="osVersion">OS Version</Label>
                  <Input id="osVersion" {...register('osVersion')} />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="databaseName">Database</Label>
                  <Input id="databaseName" {...register('databaseName')} />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="cloudProvider">Cloud Provider</Label>
                  <Input id="cloudProvider" {...register('cloudProvider')} />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="location">Location / Data Center</Label>
                  <Input id="location" {...register('location')} />
                </div>
              </div>

              <div className="space-y-1">
                <Label htmlFor="serialNumber">Serial Number</Label>
                <Input id="serialNumber" {...register('serialNumber')} />
              </div>
            </TabsContent>

            {/* ── Financial Tab ── */}
            <TabsContent value="financial" className="space-y-3">
              <div className="grid grid-cols-3 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="purchaseCost">Purchase Cost</Label>
                  <Input id="purchaseCost" type="number" min={0} {...register('purchaseCost', { valueAsNumber: true })} />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="annualCost">Annual Cost</Label>
                  <Input id="annualCost" type="number" min={0} {...register('annualCost', { valueAsNumber: true })} />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="licenseCost">License Cost</Label>
                  <Input id="licenseCost" type="number" min={0} {...register('licenseCost', { valueAsNumber: true })} />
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
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={!isDirty || isSubmitting || updateAsset.isPending}>
              {isSubmitting || updateAsset.isPending ? 'Saving…' : 'Save Changes'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
