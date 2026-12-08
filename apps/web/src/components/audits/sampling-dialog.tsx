'use client';

import { useState } from 'react';
import { Loader2, Dice5, AlertCircle } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import {
  useCreateAuditSample,
  type SamplingMethod,
  type SamplingPopulationType,
  type CreateSamplePayload,
} from '@/hooks/api/use-audits';

interface SamplingDialogProps {
  auditId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const METHODS: { id: SamplingMethod; label: string; desc: string }[] = [
  {
    id: 'random',
    label: 'Random (seeded)',
    desc: 'Deterministic shuffle — same seed reproduces the same draw.',
  },
  {
    id: 'judgmental',
    label: 'Judgmental',
    desc: 'Auditor-picked sample. Service records the rationale.',
  },
  {
    id: 'stratified',
    label: 'Stratified',
    desc: 'Per-bucket sample sizes (e.g. 5 HIGH + 3 MEDIUM findings).',
  },
];

const POPULATIONS: { id: SamplingPopulationType; label: string }[] = [
  { id: 'controls', label: 'Controls' },
  { id: 'evidence', label: 'Evidence items' },
  { id: 'users', label: 'Users' },
  { id: 'findings', label: 'Findings' },
];

export function SamplingDialog({
  auditId,
  open,
  onOpenChange,
}: SamplingDialogProps) {
  const [method, setMethod] = useState<SamplingMethod>('random');
  const [populationType, setPopulationType] =
    useState<SamplingPopulationType>('controls');
  const [sampleSize, setSampleSize] = useState<number>(10);
  const [seed, setSeed] = useState<string>('');
  const [strataField, setStrataField] = useState<string>('severity');
  const [strataSizes, setStrataSizes] = useState<string>(
    '{ "HIGH": 5, "MEDIUM": 3, "LOW": 2 }',
  );
  const [notes, setNotes] = useState<string>('');
  const [serverError, setServerError] = useState<string | null>(null);

  const createSample = useCreateAuditSample(auditId);

  function reset() {
    setMethod('random');
    setPopulationType('controls');
    setSampleSize(10);
    setSeed('');
    setNotes('');
    setStrataField('severity');
    setStrataSizes('{ "HIGH": 5, "MEDIUM": 3, "LOW": 2 }');
    setServerError(null);
  }

  async function handleSubmit() {
    setServerError(null);
    const payload: CreateSamplePayload = {
      method,
      populationType,
      sampleSize,
      ...(seed ? { seed } : {}),
      ...(notes ? { notes } : {}),
    };

    if (method === 'stratified') {
      try {
        const parsed = JSON.parse(strataSizes);
        if (typeof parsed !== 'object' || Array.isArray(parsed) || !parsed) {
          throw new Error('strata sizes must be a JSON object');
        }
        payload.strata = { field: strataField, sizes: parsed };
      } catch (e) {
        setServerError(
          `Invalid stratified config: ${(e as Error).message}. Use a JSON object like { "HIGH": 5 }.`,
        );
        return;
      }
    }

    try {
      await createSample.mutateAsync(payload);
      reset();
      onOpenChange(false);
    } catch (err: unknown) {
      const e = err as { message?: string };
      setServerError(e.message ?? 'Could not create the sample. Please try again.');
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) reset();
        onOpenChange(o);
      }}
    >
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Dice5 className="w-5 h-5 text-indigo-600" />
            Generate audit sample
          </DialogTitle>
          <DialogDescription>
            Draws a deterministic, reproducible sample from a tenant-scoped
            population. Same audit + same seed reproduces the same draw, so an
            auditor can re-run the exact selection later.
          </DialogDescription>
        </DialogHeader>

        {serverError && (
          <div className="flex items-start gap-3 p-3 rounded-xl bg-red-50 border border-red-100">
            <AlertCircle className="w-4 h-4 text-red-500 mt-0.5 flex-shrink-0" />
            <p className="text-sm text-red-600">{serverError}</p>
          </div>
        )}

        <div className="space-y-5">
          {/* Method */}
          <div>
            <label className="form-label">Sampling method</label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 mt-1">
              {METHODS.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setMethod(m.id)}
                  className={cn(
                    'text-left rounded-lg border p-3 transition-all',
                    method === m.id
                      ? 'border-indigo-500 bg-indigo-50'
                      : 'border-slate-200 hover:border-slate-300',
                  )}
                >
                  <p className="text-sm font-medium text-slate-800">{m.label}</p>
                  <p className="text-xs text-slate-500 mt-0.5">{m.desc}</p>
                </button>
              ))}
            </div>
          </div>

          {/* Population */}
          <div>
            <label className="form-label">Population</label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-1">
              {POPULATIONS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setPopulationType(p.id)}
                  className={cn(
                    'h-10 rounded-lg border text-sm font-medium transition-all',
                    populationType === p.id
                      ? 'border-indigo-500 bg-indigo-50 text-indigo-700'
                      : 'border-slate-200 hover:border-slate-300 text-slate-700',
                  )}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          {/* Sample size + seed */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="form-label">Sample size</label>
              <input
                type="number"
                min={1}
                max={10000}
                className="form-input"
                value={sampleSize}
                onChange={(e) => setSampleSize(Number(e.target.value) || 0)}
              />
            </div>
            <div>
              <label className="form-label">
                Seed{' '}
                <span className="text-slate-400 font-normal">
                  (optional — defaults to SHA-256(audit_id))
                </span>
              </label>
              <input
                type="text"
                className="form-input font-mono text-xs"
                placeholder="a3f9c8e2"
                value={seed}
                onChange={(e) => setSeed(e.target.value)}
              />
            </div>
          </div>

          {/* Stratified config */}
          {method === 'stratified' && (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-3">
              <p className="text-xs text-slate-600">
                For stratified sampling, the service buckets the population by{' '}
                <span className="font-mono">field</span> and draws the configured
                number of items from each bucket.
              </p>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="form-label">Bucket field</label>
                  <input
                    type="text"
                    className="form-input font-mono text-xs"
                    value={strataField}
                    onChange={(e) => setStrataField(e.target.value)}
                  />
                </div>
                <div>
                  <label className="form-label">Per-bucket sizes (JSON)</label>
                  <input
                    type="text"
                    className="form-input font-mono text-xs"
                    value={strataSizes}
                    onChange={(e) => setStrataSizes(e.target.value)}
                  />
                </div>
              </div>
            </div>
          )}

          {/* Notes */}
          <div>
            <label className="form-label">
              Notes{' '}
              <span className="text-slate-400 font-normal">
                (optional — rationale for the auditor&apos;s working paper)
              </span>
            </label>
            <textarea
              className="form-input min-h-[72px] text-sm resize-y"
              placeholder="e.g. Quarterly user access review covering Q1 2026 — random sample of 10 privileged accounts."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>
        </div>

        <DialogFooter className="gap-2 mt-2">
          <Button
            variant="ghost"
            onClick={() => onOpenChange(false)}
            disabled={createSample.isPending}
          >
            Cancel
          </Button>
          <Button
            onClick={handleSubmit}
            disabled={createSample.isPending || sampleSize < 1}
            className="gap-1.5"
          >
            {createSample.isPending ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Drawing sample…
              </>
            ) : (
              <>
                <Dice5 className="w-4 h-4" />
                Generate sample
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
