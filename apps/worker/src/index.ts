// ============================================================
// Secureline GRC — Temporal Worker Bootstrap
// Registers all workflows and activities, then starts the
// worker connecting to the configured Temporal server.
// ============================================================

import { Worker, NativeConnection, Runtime, DefaultLogger } from '@temporalio/worker';
import path from 'path';

// Activity modules (imported directly so Worker can bundle them)
import * as notificationActivities from './activities/notification.activities';
import * as evidenceActivities from './activities/evidence.activities';
import * as controlActivities from './activities/control.activities';
import * as auditActivities from './activities/audit.activities';

// ============================================================
// CONFIGURATION
// ============================================================

const TEMPORAL_ADDRESS = process.env.TEMPORAL_ADDRESS ?? 'localhost:7233';
const TEMPORAL_NAMESPACE = process.env.TEMPORAL_NAMESPACE ?? 'default';
const TASK_QUEUE = process.env.TEMPORAL_TASK_QUEUE ?? 'grc-main';

/**
 * Maximum concurrent activity tasks. Tune based on available
 * resources and downstream API rate limits.
 */
const MAX_CONCURRENT_ACTIVITY_TASK_EXECUTIONS =
  Number(process.env.WORKER_MAX_CONCURRENT_ACTIVITIES) || 20;

const MAX_CONCURRENT_WORKFLOW_TASK_EXECUTIONS =
  Number(process.env.WORKER_MAX_CONCURRENT_WORKFLOWS) || 50;

// ============================================================
// WORKER BOOTSTRAP
// ============================================================

async function run(): Promise<void> {
  // Configure the SDK runtime logger
  Runtime.install({
    logger: new DefaultLogger('INFO'),
  });

  console.info('[GRC Worker] Connecting to Temporal at %s (namespace: %s)', TEMPORAL_ADDRESS, TEMPORAL_NAMESPACE);

  const connection = await NativeConnection.connect({
    address: TEMPORAL_ADDRESS,
  });

  const worker = await Worker.create({
    connection,
    namespace: TEMPORAL_NAMESPACE,
    taskQueue: TASK_QUEUE,

    // Workflow bundle: Temporal will load workflows from this directory.
    // The workflowsPath must be an absolute path to the compiled JS files
    // at runtime (dist/workflows) or the TS source when using ts-node.
    workflowsPath: path.join(__dirname, 'workflows'),

    // All activities from all modules bundled together
    activities: {
      ...notificationActivities,
      ...evidenceActivities,
      ...controlActivities,
      ...auditActivities,
    },

    maxConcurrentActivityTaskExecutions: MAX_CONCURRENT_ACTIVITY_TASK_EXECUTIONS,
    maxConcurrentWorkflowTaskExecutions: MAX_CONCURRENT_WORKFLOW_TASK_EXECUTIONS,
  });

  console.info(
    '[GRC Worker] Starting worker on task queue "%s" — registered %d activity types',
    TASK_QUEUE,
    Object.keys({
      ...notificationActivities,
      ...evidenceActivities,
      ...controlActivities,
      ...auditActivities,
    }).length,
  );

  // Graceful shutdown on SIGTERM / SIGINT
  for (const signal of ['SIGTERM', 'SIGINT'] as const) {
    process.once(signal, () => {
      console.info('[GRC Worker] Received %s — initiating graceful shutdown...', signal);
      worker.shutdown();
    });
  }

  await worker.run();
  console.info('[GRC Worker] Worker stopped cleanly.');
}

run().catch((err) => {
  console.error('[GRC Worker] Fatal error — worker failed to start:', err);
  process.exit(1);
});
