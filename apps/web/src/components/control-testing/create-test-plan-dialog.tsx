'use client';

import { useState } from 'react';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import { toast } from '@/components/ui/use-toast';
import { useCreateTestPlan, useCreateTestExecution } from '@/hooks/api/use-control-testing';
import { cn } from '@/lib/utils';
import { Check, ChevronRight, FlaskConical, ClipboardList, CalendarDays, Users } from 'lucide-react';

// ── Constants ─────────────────────────────────────────────────

const PLAN_TYPES = [
  { value: 'DESIGN_EFFECTIVENESS', label: 'Design Effectiveness' },
  { value: 'OPERATIONAL_EFFECTIVENESS', label: 'Operational Effectiveness' },
  { value: 'COMPLIANCE', label: 'Compliance Testing' },
  { value: 'TECHNICAL', label: 'Technical Testing' },
  { value: 'SECURITY', label: 'Security Testing' },
  { value: 'CONFIGURATION_REVIEW', label: 'Configuration Review' },
  { value: 'WALKTHROUGH', label: 'Walkthrough' },
  { value: 'OBSERVATION', label: 'Observation' },
  { value: 'INSPECTION', label: 'Inspection' },
  { value: 'INQUIRY', label: 'Inquiry' },
  { value: 'RE_PERFORMANCE', label: 'Re-performance' },
  { value: 'AUTOMATED_VALIDATION', label: 'Automated Validation' },
  { value: 'CONTINUOUS_MONITORING', label: 'Continuous Monitoring' },
];

const FREQUENCIES = [
  { value: 'ONE_TIME', label: 'One-Time' },
  { value: 'DAILY', label: 'Daily' },
  { value: 'WEEKLY', label: 'Weekly' },
  { value: 'BIWEEKLY', label: 'Bi-Weekly' },
  { value: 'MONTHLY', label: 'Monthly' },
  { value: 'QUARTERLY', label: 'Quarterly' },
  { value: 'SEMI_ANNUAL', label: 'Semi-Annual' },
  { value: 'ANNUAL', label: 'Annual' },
  { value: 'CUSTOM', label: 'Custom' },
];

const SAMPLING_METHODS = [
  { value: 'RANDOM', label: 'Random Sampling' },
  { value: 'STATISTICAL', label: 'Statistical Sampling' },
  { value: 'JUDGMENT', label: 'Judgment Sampling' },
  { value: 'RISK_BASED', label: 'Risk-Based Sampling' },
  { value: 'FULL_POPULATION', label: 'Full Population Testing' },
];

// ── Step indicator ─────────────────────────────────────────────

const STEPS = [
  { id: 1, label: 'Identification', icon: FlaskConical },
  { id: 2, label: 'Procedure', icon: ClipboardList },
  { id: 3, label: 'Sampling', icon: CalendarDays },
  { id: 4, label: 'Scheduling', icon: CalendarDays },
  { id: 5, label: 'Ownership', icon: Users },
];

function StepIndicator({ current }: { current: number }) {
  return (
    <div className="flex items-center gap-0 mb-6">
      {STEPS.map((step, idx) => (
        <div key={step.id} className="flex items-center">
          <div className={cn(
            'flex items-center justify-center w-8 h-8 rounded-full text-xs font-semibold border-2 transition-colors',
            current === step.id
              ? 'bg-blue-600 border-blue-600 text-white'
              : current > step.id
              ? 'bg-green-100 border-green-500 text-green-700'
              : 'bg-white border-slate-300 text-slate-400',
          )}>
            {current > step.id ? <Check className="w-4 h-4" /> : step.id}
          </div>
          <span className={cn(
            'hidden sm:block text-xs ml-1 mr-1',
            current === step.id ? 'text-blue-700 font-medium' : 'text-slate-400',
          )}>
            {step.label}
          </span>
          {idx < STEPS.length - 1 && (
            <ChevronRight className="w-4 h-4 text-slate-300 flex-shrink-0" />
          )}
        </div>
      ))}
    </div>
  );
}

// ── Props ─────────────────────────────────────────────────────

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Pre-fill control ID when launched from a control detail page */
  defaultControlId?: string;
  /** If true, directly create an execution instead of a plan */
  mode?: 'plan' | 'execution';
}

// ── Main component ────────────────────────────────────────────

export default function CreateTestPlanDialog({ open, onOpenChange, defaultControlId, mode = 'plan' }: Props) {
  const [step, setStep] = useState(1);
  const [form, setForm] = useState({
    // Step 1 — Identification
    name: '',
    description: '',
    controlId: defaultControlId ?? '',
    planType: 'DESIGN_EFFECTIVENESS',
    // Step 2 — Procedure
    objective: '',
    scope: '',
    preconditions: '',
    expectedResult: '',
    passCriteria: '',
    failCriteria: '',
    acceptanceThreshold: '',
    // Step 3 — Sampling
    samplingMethod: 'RANDOM',
    populationSize: '',
    sampleSize: '',
    samplingNotes: '',
    // Step 4 — Scheduling
    frequency: 'QUARTERLY',
    plannedStart: '',
    plannedEnd: '',
    slaDays: '',
    // Step 5 — Ownership
    testerId: '',
    reviewerId: '',
    approverId: '',
    department: '',
    businessUnit: '',
    tags: '',
  });

  const createPlan = useCreateTestPlan();
  const createExecution = useCreateTestExecution();

  const isLastStep = step === STEPS.length;

  function update(key: string, value: string) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  function nextStep() {
    if (step < STEPS.length) setStep((s) => s + 1);
  }

  function prevStep() {
    if (step > 1) setStep((s) => s - 1);
  }

  async function handleSubmit() {
    if (!form.name.trim() || !form.controlId.trim()) {
      toast({ title: 'Missing required fields', description: 'Test name and Control ID are required.', variant: 'destructive' });
      return;
    }

    const payload: Record<string, unknown> = {
      name: form.name,
      description: form.description || undefined,
      controlId: form.controlId,
      planType: form.planType,
      frequency: form.frequency,
      objective: form.objective || undefined,
      scope: form.scope || undefined,
      preconditions: form.preconditions || undefined,
      expectedResult: form.expectedResult || undefined,
      passCriteria: form.passCriteria || undefined,
      failCriteria: form.failCriteria || undefined,
      acceptanceThreshold: form.acceptanceThreshold ? Number(form.acceptanceThreshold) : undefined,
      samplingMethod: form.samplingMethod || undefined,
      populationSize: form.populationSize ? Number(form.populationSize) : undefined,
      sampleSize: form.sampleSize ? Number(form.sampleSize) : undefined,
      samplingNotes: form.samplingNotes || undefined,
      plannedStart: form.plannedStart || undefined,
      plannedEnd: form.plannedEnd || undefined,
      slaDays: form.slaDays ? Number(form.slaDays) : undefined,
      testerId: form.testerId || undefined,
      reviewerId: form.reviewerId || undefined,
      approverId: form.approverId || undefined,
      department: form.department || undefined,
      businessUnit: form.businessUnit || undefined,
      tags: form.tags ? form.tags.split(',').map((t) => t.trim()).filter(Boolean) : undefined,
    };

    try {
      if (mode === 'execution') {
        await createExecution.mutateAsync({
          controlId: form.controlId,
          planType: form.planType,
          testerId: form.testerId || undefined,
          reviewerId: form.reviewerId || undefined,
          approverId: form.approverId || undefined,
          plannedStart: form.plannedStart || undefined,
          plannedEnd: form.plannedEnd || undefined,
          samplingMethod: form.samplingMethod || undefined,
          department: form.department || undefined,
        } as Record<string, unknown>);
        toast({ title: 'Test execution created', description: 'The execution is now in PLANNED status.' });
      } else {
        await createPlan.mutateAsync(payload);
        toast({ title: 'Test plan created', description: `"${form.name}" is ready for execution.` });
      }
      onOpenChange(false);
      setStep(1);
      setForm({
        name: '', description: '', controlId: defaultControlId ?? '',
        planType: 'DESIGN_EFFECTIVENESS', objective: '', scope: '', preconditions: '',
        expectedResult: '', passCriteria: '', failCriteria: '', acceptanceThreshold: '',
        samplingMethod: 'RANDOM', populationSize: '', sampleSize: '', samplingNotes: '',
        frequency: 'QUARTERLY', plannedStart: '', plannedEnd: '', slaDays: '',
        testerId: '', reviewerId: '', approverId: '', department: '', businessUnit: '', tags: '',
      });
    } catch {
      toast({ title: 'Error creating test plan', variant: 'destructive' });
    }
  }

  const isSubmitting = createPlan.isPending || createExecution.isPending;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] flex flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FlaskConical className="w-5 h-5 text-blue-600" />
            {mode === 'execution' ? 'Create Test Execution' : 'Create Test Plan'}
          </DialogTitle>
        </DialogHeader>

        <StepIndicator current={step} />

        <div className="flex-1 overflow-y-auto space-y-4 pr-1">
          {/* ── Step 1: Identification ── */}
          {step === 1 && (
            <div className="space-y-4">
              <div>
                <Label htmlFor="name">Test Name <span className="text-red-500">*</span></Label>
                <Input
                  id="name"
                  value={form.name}
                  onChange={(e) => update('name', e.target.value)}
                  placeholder="e.g. Quarterly Access Review — IAM Controls"
                  className="mt-1"
                />
              </div>
              <div>
                <Label htmlFor="description">Description</Label>
                <Textarea
                  id="description"
                  value={form.description}
                  onChange={(e) => update('description', e.target.value)}
                  placeholder="Brief description of what this test validates"
                  rows={3}
                  className="mt-1"
                />
              </div>
              <div>
                <Label htmlFor="controlId">Control ID <span className="text-red-500">*</span></Label>
                <Input
                  id="controlId"
                  value={form.controlId}
                  onChange={(e) => update('controlId', e.target.value)}
                  placeholder="UUID of the control to test"
                  className="mt-1 font-mono text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <Label>Test Type</Label>
                  <Select value={form.planType} onValueChange={(v) => update('planType', v)}>
                    <SelectTrigger className="mt-1">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {PLAN_TYPES.map((t) => (
                        <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label>Department</Label>
                  <Input
                    value={form.department}
                    onChange={(e) => update('department', e.target.value)}
                    placeholder="e.g. IT Security"
                    className="mt-1"
                  />
                </div>
              </div>
              <div>
                <Label htmlFor="tags">Tags (comma-separated)</Label>
                <Input
                  id="tags"
                  value={form.tags}
                  onChange={(e) => update('tags', e.target.value)}
                  placeholder="e.g. access-control, quarterly, iso27001"
                  className="mt-1"
                />
              </div>
            </div>
          )}

          {/* ── Step 2: Test Procedure ── */}
          {step === 2 && (
            <div className="space-y-4">
              <div>
                <Label>Test Objective</Label>
                <Textarea
                  value={form.objective}
                  onChange={(e) => update('objective', e.target.value)}
                  placeholder="What does this test aim to validate?"
                  rows={2}
                  className="mt-1"
                />
              </div>
              <div>
                <Label>Scope</Label>
                <Textarea
                  value={form.scope}
                  onChange={(e) => update('scope', e.target.value)}
                  placeholder="What systems, processes, or time periods are in scope?"
                  rows={2}
                  className="mt-1"
                />
              </div>
              <div>
                <Label>Preconditions</Label>
                <Textarea
                  value={form.preconditions}
                  onChange={(e) => update('preconditions', e.target.value)}
                  placeholder="What must be true before the test can start?"
                  rows={2}
                  className="mt-1"
                />
              </div>
              <div>
                <Label>Expected Result</Label>
                <Textarea
                  value={form.expectedResult}
                  onChange={(e) => update('expectedResult', e.target.value)}
                  placeholder="What should the test produce if the control is effective?"
                  rows={2}
                  className="mt-1"
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <Label>Pass Criteria</Label>
                  <Textarea
                    value={form.passCriteria}
                    onChange={(e) => update('passCriteria', e.target.value)}
                    placeholder="When is the result considered a PASS?"
                    rows={2}
                    className="mt-1"
                  />
                </div>
                <div>
                  <Label>Fail Criteria</Label>
                  <Textarea
                    value={form.failCriteria}
                    onChange={(e) => update('failCriteria', e.target.value)}
                    placeholder="When is the result considered a FAIL?"
                    rows={2}
                    className="mt-1"
                  />
                </div>
              </div>
              <div>
                <Label>Acceptance Threshold (%)</Label>
                <Input
                  type="number"
                  value={form.acceptanceThreshold}
                  onChange={(e) => update('acceptanceThreshold', e.target.value)}
                  placeholder="e.g. 95 — minimum pass rate required"
                  min={0}
                  max={100}
                  className="mt-1"
                />
              </div>
            </div>
          )}

          {/* ── Step 3: Sampling ── */}
          {step === 3 && (
            <div className="space-y-4">
              <p className="text-sm text-slate-500">
                Define the sampling approach to use when selecting items to test.
              </p>
              <div>
                <Label>Sampling Method</Label>
                <Select value={form.samplingMethod} onValueChange={(v) => update('samplingMethod', v)}>
                  <SelectTrigger className="mt-1">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {SAMPLING_METHODS.map((m) => (
                      <SelectItem key={m.value} value={m.value}>{m.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <Label>Population Size</Label>
                  <Input
                    type="number"
                    value={form.populationSize}
                    onChange={(e) => update('populationSize', e.target.value)}
                    placeholder="Total items in scope"
                    min={1}
                    className="mt-1"
                  />
                </div>
                <div>
                  <Label>Sample Size</Label>
                  <Input
                    type="number"
                    value={form.sampleSize}
                    onChange={(e) => update('sampleSize', e.target.value)}
                    placeholder="Items to test"
                    min={1}
                    className="mt-1"
                  />
                </div>
              </div>
              <div>
                <Label>Sampling Notes</Label>
                <Textarea
                  value={form.samplingNotes}
                  onChange={(e) => update('samplingNotes', e.target.value)}
                  placeholder="Additional notes on how samples were or will be selected"
                  rows={3}
                  className="mt-1"
                />
              </div>
            </div>
          )}

          {/* ── Step 4: Scheduling ── */}
          {step === 4 && (
            <div className="space-y-4">
              <div>
                <Label>Test Frequency</Label>
                <Select value={form.frequency} onValueChange={(v) => update('frequency', v)}>
                  <SelectTrigger className="mt-1">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {FREQUENCIES.map((f) => (
                      <SelectItem key={f.value} value={f.value}>{f.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <Label>Planned Start Date</Label>
                  <Input
                    type="date"
                    value={form.plannedStart}
                    onChange={(e) => update('plannedStart', e.target.value)}
                    className="mt-1"
                  />
                </div>
                <div>
                  <Label>Planned End Date</Label>
                  <Input
                    type="date"
                    value={form.plannedEnd}
                    onChange={(e) => update('plannedEnd', e.target.value)}
                    className="mt-1"
                  />
                </div>
              </div>
              <div>
                <Label>SLA Days</Label>
                <Input
                  type="number"
                  value={form.slaDays}
                  onChange={(e) => update('slaDays', e.target.value)}
                  placeholder="Number of days to complete the test"
                  min={1}
                  className="mt-1"
                />
              </div>
              <div>
                <Label>Business Unit</Label>
                <Input
                  value={form.businessUnit}
                  onChange={(e) => update('businessUnit', e.target.value)}
                  placeholder="e.g. Finance, Operations"
                  className="mt-1"
                />
              </div>
            </div>
          )}

          {/* ── Step 5: Ownership ── */}
          {step === 5 && (
            <div className="space-y-4">
              <p className="text-sm text-slate-500">
                Assign people responsible for executing and reviewing this test.
                These can be changed later on individual executions.
              </p>
              <div>
                <Label>Tester (User UUID)</Label>
                <Input
                  value={form.testerId}
                  onChange={(e) => update('testerId', e.target.value)}
                  placeholder="UUID of the user who will execute the test"
                  className="mt-1 font-mono text-sm"
                />
              </div>
              <div>
                <Label>Reviewer (User UUID)</Label>
                <Input
                  value={form.reviewerId}
                  onChange={(e) => update('reviewerId', e.target.value)}
                  placeholder="UUID of the user who will review results"
                  className="mt-1 font-mono text-sm"
                />
              </div>
              <div>
                <Label>Approver (User UUID)</Label>
                <Input
                  value={form.approverId}
                  onChange={(e) => update('approverId', e.target.value)}
                  placeholder="UUID of the final approver"
                  className="mt-1 font-mono text-sm"
                />
              </div>
            </div>
          )}
        </div>

        <DialogFooter className="border-t pt-4 mt-2 flex justify-between items-center">
          <Button variant="outline" onClick={prevStep} disabled={step === 1}>
            Back
          </Button>
          <div className="flex gap-2">
            <Button variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            {isLastStep ? (
              <Button onClick={handleSubmit} disabled={isSubmitting}>
                {isSubmitting ? 'Creating…' : mode === 'execution' ? 'Create Execution' : 'Create Test Plan'}
              </Button>
            ) : (
              <Button onClick={nextStep}>
                Next <ChevronRight className="ml-1 w-4 h-4" />
              </Button>
            )}
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
