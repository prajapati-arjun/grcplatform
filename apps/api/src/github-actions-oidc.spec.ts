// SECURITY (I1): Lock in that every GitHub Actions workflow uses
// OIDC federation to obtain short-lived AWS credentials instead of
// long-lived `aws-access-key-id` / `aws-secret-access-key` pairs
// stored as repo secrets.
//
// Static IAM user keys are a high-value target on CI — they do not
// rotate, they grant long-lived access, and any compromise (leaked
// log, forked PR, malicious dependency in a build step) yields
// credentials that are valid until a human notices. GitHub's OIDC
// provider exchanges a per-run token for a short-lived STS session
// via `aws-actions/configure-aws-credentials`'s `role-to-assume`
// input — no static key ever exists on disk.
//
// This test parses every workflow YAML and asserts two contracts:
//
//   1. No step references `AWS_ACCESS_KEY_ID` or
//      `AWS_SECRET_ACCESS_KEY` as a secret or env variable.
//   2. Every `configure-aws-credentials` step passes `role-to-assume`
//      and the workflow (or job) declares `permissions: id-token:
//      write` — otherwise the OIDC exchange will fail at runtime.
//
// If a workflow legitimately needs a long-lived credential (e.g. for
// a vendor-managed service that does not support STS), add a
// narrowly-scoped allow-list entry below AND justify the exception
// in a comment on the workflow file itself.

import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';
import { load as parseYaml } from 'js-yaml';

// ── Workflow discovery ──────────────────────────────────────────
//
// Resolve the workflows directory from the repo root. `__dirname`
// is `apps/api/src/` at runtime, so climb three levels to the repo
// root (NEWGRC/).
const WORKFLOW_DIR = join(__dirname, '..', '..', '..', '.github', 'workflows');

function listWorkflowFiles(): string[] {
  return readdirSync(WORKFLOW_DIR)
    .filter((name) => name.endsWith('.yml') || name.endsWith('.yaml'))
    .map((name) => join(WORKFLOW_DIR, name));
}

type GhaStep = {
  uses?: string;
  with?: Record<string, unknown>;
  env?: Record<string, unknown>;
  run?: string;
  name?: string;
};

type GhaJob = {
  steps?: GhaStep[];
  permissions?: Record<string, string> | string;
  env?: Record<string, unknown>;
};

type GhaWorkflow = {
  name?: string;
  permissions?: Record<string, string> | string;
  env?: Record<string, unknown>;
  jobs?: Record<string, GhaJob>;
};

function loadWorkflow(path: string): GhaWorkflow {
  const raw = readFileSync(path, 'utf8');
  const parsed = parseYaml(raw) as GhaWorkflow;
  if (!parsed || typeof parsed !== 'object') {
    throw new Error(`Could not parse workflow YAML: ${path}`);
  }
  return parsed;
}

function allSteps(wf: GhaWorkflow): GhaStep[] {
  const out: GhaStep[] = [];
  for (const job of Object.values(wf.jobs ?? {})) {
    for (const step of job.steps ?? []) out.push(step);
  }
  return out;
}

function stringifiedPayload(wf: GhaWorkflow): string {
  return JSON.stringify(wf);
}

// Workflow files that legitimately need static keys MUST be named
// here with justification. Empty list is the secure default.
const STATIC_KEY_EXCEPTIONS: ReadonlySet<string> = new Set();

function hasIdTokenWrite(wf: GhaWorkflow, job?: GhaJob): boolean {
  const candidates: (Record<string, string> | string | undefined)[] = [
    job?.permissions,
    wf.permissions,
  ];
  for (const perms of candidates) {
    if (!perms) continue;
    if (typeof perms === 'string') continue; // 'read-all' etc. does not grant id-token
    if (perms['id-token'] === 'write') return true;
  }
  return false;
}

describe('GitHub Actions — I1: OIDC federation for AWS', () => {
  const workflowFiles = listWorkflowFiles();

  it('workflow directory is non-empty (sanity)', () => {
    expect(workflowFiles.length).toBeGreaterThan(0);
  });

  describe.each(workflowFiles)('%s', (filePath) => {
    const fileName = filePath.split('/').pop()!;

    it('does not reference AWS_ACCESS_KEY_ID', () => {
      if (STATIC_KEY_EXCEPTIONS.has(fileName)) return;
      const wf = loadWorkflow(filePath);
      const haystack = stringifiedPayload(wf);
      expect(haystack).not.toMatch(/AWS_ACCESS_KEY_ID/);
    });

    it('does not reference AWS_SECRET_ACCESS_KEY', () => {
      if (STATIC_KEY_EXCEPTIONS.has(fileName)) return;
      const wf = loadWorkflow(filePath);
      const haystack = stringifiedPayload(wf);
      expect(haystack).not.toMatch(/AWS_SECRET_ACCESS_KEY/);
    });

    it('does not pass aws-access-key-id to configure-aws-credentials', () => {
      if (STATIC_KEY_EXCEPTIONS.has(fileName)) return;
      const wf = loadWorkflow(filePath);
      for (const step of allSteps(wf)) {
        if (step.uses?.startsWith('aws-actions/configure-aws-credentials@')) {
          const w = step.with ?? {};
          expect(w).not.toHaveProperty('aws-access-key-id');
          expect(w).not.toHaveProperty('aws-secret-access-key');
        }
      }
    });

    it('every configure-aws-credentials step passes role-to-assume', () => {
      if (STATIC_KEY_EXCEPTIONS.has(fileName)) return;
      const wf = loadWorkflow(filePath);
      const steps = allSteps(wf).filter((s) =>
        s.uses?.startsWith('aws-actions/configure-aws-credentials@'),
      );
      for (const step of steps) {
        const w = (step.with ?? {}) as Record<string, unknown>;
        expect(typeof w['role-to-assume']).toBe('string');
        expect(w['role-to-assume']).not.toEqual('');
      }
    });

    it('jobs that configure AWS credentials declare id-token: write', () => {
      if (STATIC_KEY_EXCEPTIONS.has(fileName)) return;
      const wf = loadWorkflow(filePath);
      for (const [jobName, job] of Object.entries(wf.jobs ?? {})) {
        const usesOidc = (job.steps ?? []).some((s) =>
          s.uses?.startsWith('aws-actions/configure-aws-credentials@'),
        );
        if (!usesOidc) continue;
        const ok = hasIdTokenWrite(wf, job);
        if (!ok) {
          throw new Error(
            `Job "${jobName}" in ${fileName} runs configure-aws-credentials ` +
              'but does not grant id-token: write permission. The OIDC ' +
              "exchange will fail at runtime. Add 'permissions: { id-token: " +
              "write }' at the job or workflow level.",
          );
        }
        expect(ok).toBe(true);
      }
    });
  });
});
