'use client';

import { useState, useCallback, useRef } from 'react';
import Papa from 'papaparse';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { toast } from '@/components/ui/use-toast';
import {
  Upload,
  FileSpreadsheet,
  Download,
  CheckCircle2,
  AlertCircle,
  ArrowRight,
  X,
  RefreshCw,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useBulkImportAssets } from '@/hooks/api';
import type { AssetType } from '@/types/api';

// ── Column alias resolution ──────────────────────────────────────────────────

const FIELD_ALIASES: Record<string, string[]> = {
  resourceId:           ['resource_id', 'resource id', 'resourceid', 'id'],
  resourceName:         ['resource_name', 'resource name', 'resourcename', 'name'],
  assetType:            ['asset_type', 'assettype', 'type'],
  assetStatus:          ['asset_status', 'assetstatus', 'status'],
  source:               ['source'],
  description:          ['description', 'desc'],
  environment:          ['environment', 'env'],
  classification:       ['classification', 'class'],
  department:           ['department', 'dept'],
  costCenter:           ['cost_center', 'costcenter', 'cost center'],
  projectName:          ['project_name', 'projectname', 'project'],
  businessProcess:      ['business_process', 'businessprocess'],
  criticalService:      ['critical_service', 'criticalservice'],
  vendorName:           ['vendor_name', 'vendorname', 'vendor'],
  supplierName:         ['supplier_name', 'suppliername', 'supplier'],
  mspName:              ['msp_name', 'mspname', 'msp'],
  confidentialityLevel: ['confidentiality_level', 'confidentiality', 'confidentiality level'],
  integrityLevel:       ['integrity_level', 'integrity', 'integrity level'],
  availabilityLevel:    ['availability_level', 'availability', 'availability level'],
  isCriticalData:       ['is_critical_data', 'critical_data', 'critical data'],
  isMonitoringEnabled:  ['is_monitoring_enabled', 'monitoring_enabled', 'monitoring'],
  hostname:             ['hostname', 'host'],
  ipAddress:            ['ip_address', 'ip address', 'ip'],
  macAddress:           ['mac_address', 'mac address', 'mac'],
  operatingSystem:      ['operating_system', 'os'],
  osVersion:            ['os_version', 'osversion'],
  databaseName:         ['database_name', 'database', 'db'],
  cloudProvider:        ['cloud_provider', 'cloud provider', 'cloud'],
  location:             ['location', 'datacenter', 'data_center'],
  purchaseCost:         ['purchase_cost', 'purchase cost', 'purchase price'],
  annualCost:           ['annual_cost', 'annual cost'],
  licenseCost:          ['license_cost', 'license cost'],
  renewalDate:          ['renewal_date', 'renewal date'],
  acquisitionDate:      ['acquisition_date', 'acquisition date'],
  goLiveDate:           ['go_live_date', 'go live date', 'golivedate'],
  nextReviewDate:       ['next_review_date', 'next review date', 'review date'],
  retirementDate:       ['retirement_date', 'retirement date'],
};

const ALIAS_MAP: Record<string, string> = {};
for (const [field, aliases] of Object.entries(FIELD_ALIASES)) {
  ALIAS_MAP[field.toLowerCase()] = field;
  for (const alias of aliases) ALIAS_MAP[alias.toLowerCase()] = field;
}

function resolveHeader(header: string): string {
  return ALIAS_MAP[header.toLowerCase().trim()] ?? header;
}

const REQUIRED_FIELDS = ['resourceId', 'resourceName'];

// ── Template download ────────────────────────────────────────────────────────

function downloadTemplate(assetType: AssetType) {
  const headers = [
    'resourceId', 'resourceName', 'assetType', 'source', 'environment',
    'classification', 'description', 'department', 'hostname', 'ipAddress',
  ];
  const example = [
    'vm-001', 'prod-web-01', assetType, 'AWS', 'PRODUCTION',
    'INTERNAL', 'Primary web server', 'Engineering', 'prod-web-01.internal', '10.0.0.1',
  ];
  const csv = [headers.join(','), example.join(',')].join('\n');
  const blob = new Blob([csv], { type: 'text/csv' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `asset-import-template-${assetType.toLowerCase()}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

// ── Types ────────────────────────────────────────────────────────────────────

interface ParsedRow {
  _index: number;
  _errors: string[];
  [key: string]: any;
}

interface ImportResult {
  created: number;
  skipped: number;
  errors: string[];
}

type Step = 'upload' | 'preview' | 'result';

interface ImportAssetsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  assetType: AssetType;
  assetTypeLabel: string;
}

// ── Component ────────────────────────────────────────────────────────────────

export function ImportAssetsDialog({
  open,
  onOpenChange,
  assetType,
  assetTypeLabel,
}: ImportAssetsDialogProps) {
  const [step, setStep]           = useState<Step>('upload');
  const [isDragging, setIsDragging] = useState(false);
  const [fileName, setFileName]   = useState('');
  const [rows, setRows]           = useState<ParsedRow[]>([]);
  const [parseError, setParseError] = useState<string | null>(null);
  const [isParsing, setIsParsing] = useState(false);
  const [result, setResult]       = useState<ImportResult | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const bulkImport = useBulkImportAssets();

  const resetState = () => {
    setStep('upload');
    setFileName('');
    setRows([]);
    setParseError(null);
    setResult(null);
  };

  const handleClose = (open: boolean) => {
    if (!open) resetState();
    onOpenChange(open);
  };

  const normalizeRows = useCallback(
    (rawRows: Record<string, string>[]): ParsedRow[] =>
      rawRows.map((raw, idx) => {
        const row: ParsedRow = { _index: idx + 1, _errors: [] };
        for (const [header, value] of Object.entries(raw)) {
          row[resolveHeader(header)] = String(value ?? '').trim();
        }
        if (!row.assetType) row.assetType = assetType;
        for (const f of REQUIRED_FIELDS) {
          if (!row[f]) row._errors.push(`Missing ${f}`);
        }
        return row;
      }),
    [assetType],
  );

  const parseFile = useCallback(async (file: File) => {
    setIsParsing(true);
    setParseError(null);

    try {
      const ext = file.name.split('.').pop()?.toLowerCase();
      let rawRows: Record<string, string>[] = [];

      if (ext === 'csv') {
        rawRows = await new Promise<Record<string, string>[]>((resolve, reject) => {
          Papa.parse<Record<string, string>>(file, {
            header: true,
            skipEmptyLines: true,
            complete: (r) => resolve(r.data),
            error: (err) => reject(new Error(err.message)),
          });
        });
      } else if (ext === 'xlsx' || ext === 'xls') {
        const XLSX = await import('xlsx');
        const buffer = await file.arrayBuffer();
        const wb = XLSX.read(buffer, { type: 'array' });
        const ws = wb.Sheets[wb.SheetNames[0]];
        rawRows = XLSX.utils.sheet_to_json<Record<string, string>>(ws, { defval: '' });
      } else {
        throw new Error('Unsupported file type. Please upload a .csv or .xlsx file.');
      }

      if (rawRows.length === 0) throw new Error('File contains no data rows.');

      setRows(normalizeRows(rawRows));
      setFileName(file.name);
      setStep('preview');
    } catch (err: any) {
      setParseError(err.message);
    } finally {
      setIsParsing(false);
    }
  }, [normalizeRows]);

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files[0];
    if (file) parseFile(file);
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) parseFile(file);
    e.target.value = '';
  };

  const handleImport = async () => {
    const validRows = rows
      .filter((r) => r._errors.length === 0)
      .map(({ _index: _i, _errors: _e, ...rest }) => rest);

    try {
      const res = await bulkImport.mutateAsync(validRows as any);
      setResult(res);
      setStep('result');
    } catch (err: any) {
      toast({ title: 'Import failed', description: err?.response?.data?.message ?? err.message, variant: 'destructive' });
    }
  };

  const validCount   = rows.filter((r) => r._errors.length === 0).length;
  const invalidCount = rows.length - validCount;

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="sm:max-w-3xl flex flex-col max-h-[90vh]">
        <DialogHeader>
          <DialogTitle>Import {assetTypeLabel} from CSV / XLSX</DialogTitle>
        </DialogHeader>

        {/* ── Step indicator ── */}
        <div className="flex items-center gap-2 text-xs text-muted-foreground pb-2 border-b border-border">
          {(['upload', 'preview', 'result'] as Step[]).map((s, i) => (
            <span key={s} className="flex items-center gap-2">
              {i > 0 && <span className="text-border">›</span>}
              <span className={cn('capitalize', step === s ? 'text-primary font-medium' : '')}>
                {s === 'upload' ? '1. Upload' : s === 'preview' ? '2. Preview' : '3. Result'}
              </span>
            </span>
          ))}
        </div>

        {/* ── Step: Upload ── */}
        {step === 'upload' && (
          <div className="flex-1 overflow-auto space-y-4 py-2">
            <div
              role="button"
              tabIndex={0}
              onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              onClick={() => !isParsing && inputRef.current?.click()}
              onKeyDown={(e) => e.key === 'Enter' && !isParsing && inputRef.current?.click()}
              className={cn(
                'flex flex-col items-center justify-center rounded-lg border-2 border-dashed px-8 py-14 text-center cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                isDragging ? 'border-primary bg-primary/5' : 'border-border hover:border-primary/50 hover:bg-muted/30',
                isParsing && 'pointer-events-none opacity-60',
              )}
            >
              <input
                ref={inputRef}
                type="file"
                accept=".csv,.xlsx,.xls"
                className="sr-only"
                onChange={handleInputChange}
              />
              {isParsing ? (
                <>
                  <RefreshCw className="h-10 w-10 text-primary animate-spin mb-3" />
                  <p className="text-sm font-medium">Parsing file…</p>
                </>
              ) : (
                <>
                  <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-muted">
                    <Upload className="h-7 w-7 text-muted-foreground" />
                  </div>
                  <p className="text-sm font-semibold">Drop a CSV or XLSX file here</p>
                  <p className="mt-1 text-xs text-muted-foreground">or click to browse · max 10 MB</p>
                </>
              )}
            </div>

            {parseError && (
              <div className="flex items-start gap-2 rounded-md bg-destructive/10 border border-destructive/20 px-3 py-2 text-sm text-destructive">
                <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
                {parseError}
              </div>
            )}

            <div className="flex items-center justify-between pt-2 border-t border-border">
              <p className="text-xs text-muted-foreground">
                Required columns:{' '}
                <code className="rounded bg-muted px-1">resourceId</code>,{' '}
                <code className="rounded bg-muted px-1">resourceName</code>
              </p>
              <Button variant="outline" size="sm" onClick={() => downloadTemplate(assetType)}>
                <Download className="w-3.5 h-3.5 mr-1.5" />
                Download Template
              </Button>
            </div>
          </div>
        )}

        {/* ── Step: Preview ── */}
        {step === 'preview' && (
          <>
            <div className="flex items-center justify-between py-1.5">
              <div className="flex items-center gap-3 text-sm">
                <FileSpreadsheet className="w-4 h-4 text-muted-foreground shrink-0" />
                <span className="font-medium truncate max-w-[200px]">{fileName}</span>
                <Badge variant="outline" className="text-xs">{rows.length} rows</Badge>
                {validCount > 0 && (
                  <span className="flex items-center gap-1 text-xs text-green-600 dark:text-green-400">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {validCount} valid
                  </span>
                )}
                {invalidCount > 0 && (
                  <span className="flex items-center gap-1 text-xs text-destructive">
                    <AlertCircle className="w-3.5 h-3.5" />
                    {invalidCount} invalid
                  </span>
                )}
              </div>
              <Button variant="ghost" size="sm" className="h-7 text-xs shrink-0" onClick={() => setStep('upload')}>
                <X className="w-3 h-3 mr-1" />
                Change file
              </Button>
            </div>

            <div className="flex-1 overflow-auto border border-border rounded-md min-h-0">
              <table className="w-full text-xs">
                <thead className="bg-muted/50 sticky top-0 z-10">
                  <tr>
                    <th className="px-3 py-2 text-left font-semibold text-muted-foreground w-8">#</th>
                    <th className="px-3 py-2 text-left font-semibold text-muted-foreground">Resource ID</th>
                    <th className="px-3 py-2 text-left font-semibold text-muted-foreground">Resource Name</th>
                    <th className="px-3 py-2 text-left font-semibold text-muted-foreground">Asset Type</th>
                    <th className="px-3 py-2 text-left font-semibold text-muted-foreground">Source</th>
                    <th className="px-3 py-2 text-left font-semibold text-muted-foreground">Environment</th>
                    <th className="px-3 py-2 text-left font-semibold text-muted-foreground">Status</th>
                    <th className="px-3 py-2 text-left font-semibold text-muted-foreground w-24">Validation</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {rows.slice(0, 100).map((row) => (
                    <tr
                      key={row._index}
                      className={cn(
                        row._errors.length > 0
                          ? 'bg-destructive/5'
                          : 'hover:bg-muted/30',
                      )}
                    >
                      <td className="px-3 py-1.5 text-muted-foreground">{row._index}</td>
                      <td className="px-3 py-1.5 font-mono">
                        {row.resourceId || <span className="text-destructive italic">missing</span>}
                      </td>
                      <td className="px-3 py-1.5 max-w-[160px] truncate">
                        {row.resourceName || <span className="text-destructive italic">missing</span>}
                      </td>
                      <td className="px-3 py-1.5 text-muted-foreground">{row.assetType}</td>
                      <td className="px-3 py-1.5 text-muted-foreground">{row.source || '—'}</td>
                      <td className="px-3 py-1.5 text-muted-foreground">{row.environment || '—'}</td>
                      <td className="px-3 py-1.5 text-muted-foreground">{row.assetStatus || 'ACTIVE'}</td>
                      <td className="px-3 py-1.5">
                        {row._errors.length === 0 ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-green-500" />
                        ) : (
                          <span className="text-destructive" title={row._errors.join(', ')}>
                            <AlertCircle className="w-3.5 h-3.5" />
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {rows.length > 100 && (
                <div className="text-center text-xs text-muted-foreground py-2 border-t border-border bg-muted/20">
                  Showing first 100 of {rows.length} rows
                </div>
              )}
            </div>

            {invalidCount > 0 && (
              <div className="rounded-md bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 px-3 py-2 text-sm">
                <div className="flex items-center gap-1.5 font-medium text-amber-800 dark:text-amber-300 mb-1">
                  <AlertCircle className="w-3.5 h-3.5" />
                  {invalidCount} row{invalidCount !== 1 ? 's' : ''} with errors — will be skipped
                </div>
                <ul className="list-disc list-inside text-xs text-amber-700 dark:text-amber-400 space-y-0.5 max-h-16 overflow-y-auto">
                  {rows
                    .filter((r) => r._errors.length > 0)
                    .slice(0, 5)
                    .map((r) => (
                      <li key={r._index}>Row {r._index}: {r._errors.join(', ')}</li>
                    ))}
                  {invalidCount > 5 && <li>…and {invalidCount - 5} more</li>}
                </ul>
              </div>
            )}

            <DialogFooter>
              <Button variant="outline" onClick={() => setStep('upload')}>
                Back
              </Button>
              <Button
                onClick={handleImport}
                disabled={validCount === 0 || bulkImport.isPending}
              >
                {bulkImport.isPending ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 mr-2 animate-spin" />
                    Importing…
                  </>
                ) : (
                  <>
                    Import {validCount} Asset{validCount !== 1 ? 's' : ''}
                    <ArrowRight className="w-3.5 h-3.5 ml-2" />
                  </>
                )}
              </Button>
            </DialogFooter>
          </>
        )}

        {/* ── Step: Result ── */}
        {step === 'result' && result && (
          <>
            <div className="flex-1 overflow-auto space-y-4 py-4">
              <div className="grid grid-cols-3 gap-3">
                <div className="rounded-lg border border-border p-4 text-center">
                  <div className="text-3xl font-bold text-green-600 dark:text-green-400">
                    {result.created}
                  </div>
                  <div className="text-sm text-muted-foreground mt-1">Created</div>
                </div>
                <div className="rounded-lg border border-border p-4 text-center">
                  <div className="text-3xl font-bold text-yellow-600 dark:text-yellow-400">
                    {result.skipped}
                  </div>
                  <div className="text-sm text-muted-foreground mt-1">Skipped</div>
                </div>
                <div className="rounded-lg border border-border p-4 text-center">
                  <div className={cn(
                    'text-3xl font-bold',
                    result.errors.length > 0 ? 'text-destructive' : 'text-muted-foreground',
                  )}>
                    {result.errors.length}
                  </div>
                  <div className="text-sm text-muted-foreground mt-1">Errors</div>
                </div>
              </div>

              {result.created > 0 && (
                <div className="flex items-center gap-2 rounded-md bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800 px-3 py-2.5 text-sm text-green-700 dark:text-green-400">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  {result.created} asset{result.created !== 1 ? 's' : ''} successfully imported
                </div>
              )}

              {result.errors.length > 0 && (
                <div className="rounded-md border border-destructive/30 bg-destructive/5 overflow-hidden">
                  <div className="flex items-center gap-1.5 px-3 py-2 border-b border-destructive/20 text-sm font-medium text-destructive">
                    <AlertCircle className="w-4 h-4" />
                    Import Errors
                  </div>
                  <ul className="divide-y divide-border max-h-48 overflow-y-auto">
                    {result.errors.map((err, i) => (
                      <li key={i} className="px-3 py-2 text-xs text-muted-foreground">
                        {err}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            <DialogFooter>
              {result.errors.length > 0 && (
                <Button variant="outline" onClick={resetState}>
                  Import More
                </Button>
              )}
              <Button onClick={() => handleClose(false)}>Done</Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
