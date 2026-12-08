/**
 * WorkflowExecutionProcessor — focused unit tests.
 *
 * v1 ships with one critical behavioural test: H3 idempotency on
 * BullMQ redelivery. The full DAG-walk integration test is deferred
 * (see fix commit body) — covering it properly needs a Redis-backed
 * Bull queue + a real PrismaService, which belongs in the e2e suite.
 *
 * What this test actually covers:
 *   - When `workflow_executions.steps_log` already records step "s1"
 *     as `status: 'success'`, the processor MUST NOT call its handler
 *     a second time on a redelivery. The handler's side effects (HTTP
 *     calls, CAPA inserts, notifications) are not idempotent and
 *     re-running them would corrupt downstream systems.
 */
import { WorkflowExecutionProcessor } from './workflow-execution.processor';
import {
  StepExecutionContext,
  StepHandler,
  WorkflowStepType,
} from './types/step.types';

describe('WorkflowExecutionProcessor — H3 idempotency on redelivery', () => {
  function makeHandler(
    type: WorkflowStepType,
    execMock: jest.Mock,
  ): StepHandler {
    return {
      type,
      execute: (ctx: StepExecutionContext) => execMock(ctx),
    };
  }

  function buildHarness() {
    // Keep state across the two `withTenantTransaction` calls (load +
    // step execute) — the processor passes the SAME tx to both.
    const txClient = {} as any;

    const prisma = {
      withTenantTransaction: jest.fn(async (_tenantId: string, fn: any) =>
        fn(txClient),
      ),
    } as any;

    const httpExec = jest.fn();
    const httpCallHandler = makeHandler('http_call', httpExec);

    const notifExec = jest.fn();
    const notificationHandler = makeHandler('notification', notifExec);

    const taskHandler = makeHandler('task', jest.fn());
    const waitHandler = makeHandler('wait', jest.fn());
    const approvalHandler = makeHandler('approval', jest.fn());

    const executionService = {
      markRunning: jest.fn().mockResolvedValue(undefined),
      markCompleted: jest.fn().mockResolvedValue(undefined),
      markFailed: jest.fn().mockResolvedValue(undefined),
      scheduleResume: jest.fn().mockResolvedValue(undefined),
      appendStepLog: jest.fn().mockResolvedValue(undefined),
    } as any;

    const processor = new WorkflowExecutionProcessor(
      prisma,
      executionService,
      notificationHandler as any,
      taskHandler as any,
      httpCallHandler as any,
      waitHandler as any,
      approvalHandler as any,
    );

    return {
      processor,
      prisma,
      executionService,
      httpExec,
      notifExec,
      txClient,
    };
  }

  it('skips a step already recorded as success in steps_log on BullMQ redelivery', async () => {
    const { processor, prisma, executionService, httpExec, notifExec } =
      buildHarness();

    // First $queryRaw call returns the execution row WITH steps_log
    // showing s1 already succeeded — simulate Redis AOF replay /
    // worker-crash redelivery.
    const firstTx = {
      $queryRaw: jest.fn().mockResolvedValue([
        {
          id: 'exec-1',
          status: 'running',
          steps: [
            {
              id: 's1',
              type: 'http_call',
              name: 'http',
              config: { url: 'https://example.com' },
              next: 's2',
            },
            {
              id: 's2',
              type: 'notification',
              name: 'notify',
              config: { channel: 'in_app' },
            },
          ],
          trigger_payload: {},
          steps_log: [
            {
              stepId: 's1',
              type: 'http_call',
              status: 'success',
              startedAt: '2026-05-03T00:00:00Z',
              completedAt: '2026-05-03T00:00:01Z',
              output: { status: 200 },
            },
          ],
          created_by: null,
          workflow_id: 'wf-1',
        },
      ]),
    } as any;

    // The processor's `withTenantTransaction` runs both the initial
    // load (using $queryRaw) and the per-step handler invocation. The
    // load tx needs $queryRaw; the step tx is the bare object passed
    // to the handler. Route both to the same client for simplicity.
    prisma.withTenantTransaction.mockImplementation(
      async (_tenantId: string, fn: any) => fn(firstTx),
    );

    notifExec.mockResolvedValue({ status: 'success', output: {} });

    await (processor as any).handle(
      { tenantId: 'tenant-a', executionId: 'exec-1' },
      false,
    );

    // s1 must NOT have run a second time — its handler stays clean.
    expect(httpExec).not.toHaveBeenCalled();
    // s2 SHOULD run normally (it has no prior success log).
    expect(notifExec).toHaveBeenCalledTimes(1);
    // Final completion fires.
    expect(executionService.markCompleted).toHaveBeenCalledWith(
      'tenant-a',
      'exec-1',
    );
  });
});
