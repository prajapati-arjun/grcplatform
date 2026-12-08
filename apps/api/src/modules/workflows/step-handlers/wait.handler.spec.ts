import { WaitStepHandler } from './wait.handler';
import { StepExecutionContext } from '../types/step.types';

describe('WaitStepHandler', () => {
  function ctx(config: Record<string, unknown>): StepExecutionContext {
    return {
      tenantId: 'tenant-1',
      executionId: 'exec-1',
      workflowId: 'wf-1',
      step: { id: 'step-wait', type: 'wait', name: 'Wait', config },
      triggerPayload: {},
      prismaTenantClient: {} as any,
      createdBy: null,
    };
  }

  it('returns waiting with resumeAt = now + durationSeconds', async () => {
    const handler = new WaitStepHandler();
    const before = Date.now();
    const result = await handler.execute(ctx({ durationSeconds: 60 }));
    const after = Date.now();

    expect(result.status).toBe('waiting');
    if (result.status === 'waiting') {
      const ts = result.resumeAt.getTime();
      expect(ts).toBeGreaterThanOrEqual(before + 60_000);
      expect(ts).toBeLessThanOrEqual(after + 60_000 + 50);
      expect(result.reason).toBe('wait_step');
    }
  });

  it('returns waiting with resumeAt = untilIso when set', async () => {
    const handler = new WaitStepHandler();
    const future = new Date(Date.now() + 5_000).toISOString();
    const result = await handler.execute(ctx({ untilIso: future }));
    expect(result.status).toBe('waiting');
    if (result.status === 'waiting') {
      expect(result.resumeAt.toISOString()).toBe(future);
    }
  });

  it('returns failed when neither config field is present', async () => {
    const handler = new WaitStepHandler();
    const result = await handler.execute(ctx({}));
    expect(result.status).toBe('failed');
    if (result.status === 'failed') {
      expect(result.error).toBe('invalid_wait_config');
    }
  });

  it('returns failed for invalid untilIso', async () => {
    const handler = new WaitStepHandler();
    const result = await handler.execute(ctx({ untilIso: 'not-a-date' }));
    expect(result.status).toBe('failed');
  });

  it('returns failed for non-positive durationSeconds', async () => {
    const handler = new WaitStepHandler();
    const result = await handler.execute(ctx({ durationSeconds: -1 }));
    expect(result.status).toBe('failed');
  });

  it('returns failed (wait_until_in_past) when untilIso is in the past', async () => {
    const handler = new WaitStepHandler();
    const result = await handler.execute(
      ctx({ untilIso: '2020-01-01T00:00:00Z' }),
    );
    expect(result.status).toBe('failed');
    if (result.status === 'failed') {
      expect(result.error).toBe('wait_until_in_past');
    }
  });
});
