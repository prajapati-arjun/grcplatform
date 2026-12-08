/**
 * WaitStepHandler — defers the rest of the workflow execution until a
 * computed `resumeAt`.
 *
 * Returns `{ status: 'waiting', resumeAt, reason }`. The processor
 * detects the `waiting` status and schedules a delayed BullMQ job to
 * pick the run back up at the resume time. The current step does NOT
 * mark the execution failed — it's a pause, not an error.
 *
 * Config shape:
 *   { durationSeconds: number }   — relative to now
 *   { untilIso: string }          — absolute ISO 8601 timestamp
 *
 * Validation: at least one of the two fields must be present and the
 * resulting resumeAt must be a valid Date strictly after now (or now
 * itself). Otherwise the handler returns `failed` with a clear error.
 */
import { Injectable } from '@nestjs/common';
import {
  StepExecutionContext,
  StepHandler,
  StepResult,
  WorkflowStepType,
} from '../types/step.types';

interface WaitConfig {
  durationSeconds?: number;
  untilIso?: string;
}

@Injectable()
export class WaitStepHandler implements StepHandler {
  readonly type: WorkflowStepType = 'wait';

  async execute(ctx: StepExecutionContext): Promise<StepResult> {
    const cfg = (ctx.step.config ?? {}) as WaitConfig;

    if (cfg.untilIso !== undefined) {
      const parsed = new Date(cfg.untilIso);
      if (Number.isNaN(parsed.getTime())) {
        return { status: 'failed', error: 'invalid_until_iso' };
      }
      // A timestamp at or before "now" is almost always misconfiguration
      // (e.g. an absolute date the workflow author forgot to update). The
      // worst-case symptom is a misleading `waiting` log entry that fires
      // immediately on the next tick — fail loud instead.
      if (parsed.getTime() <= Date.now()) {
        return { status: 'failed', error: 'wait_until_in_past' };
      }
      return { status: 'waiting', resumeAt: parsed, reason: 'wait_step' };
    }

    if (typeof cfg.durationSeconds === 'number' && cfg.durationSeconds > 0) {
      const resumeAt = new Date(Date.now() + cfg.durationSeconds * 1000);
      return { status: 'waiting', resumeAt, reason: 'wait_step' };
    }

    return { status: 'failed', error: 'invalid_wait_config' };
  }
}
