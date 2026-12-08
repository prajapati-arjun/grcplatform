/**
 * HttpCallStepHandler — outbound HTTP step.
 *
 *   - Uses Node 18+ global `fetch`.
 *   - For POST/PUT/DELETE with a body, signs the JSON-stringified body
 *     with HMAC-SHA-256 using `config.signingSecretKey` and attaches
 *     `X-Secureline-Signature: sha256=<hex>`. Receivers verify the
 *     signature to ensure the request came from the platform.
 *   - 30-second hard timeout via AbortController. Aborted/non-2xx
 *     responses → `{ status: 'failed', error }`.
 *   - SSRF defence: every URL is run through `assertSafeUrl` before
 *     being passed to fetch. Loopback (127.0.0.0/8, ::1, localhost),
 *     link-local (169.254.0.0/16 — incl. cloud IMDS endpoints) and
 *     RFC-1918 private ranges (10/8, 172.16/12, 192.168/16) are
 *     rejected outright. `.internal` and `.local` suffixes are also
 *     rejected to block container-DNS service hostnames such as
 *     `db.internal` or `service.local`. Anything other than http/https
 *     is rejected as `invalid_url_protocol`.
 *
 * Security note: secrets in workflow step config are stored alongside
 * the workflow JSON. For production deployments where secrets cannot
 * leave the credential vault, callers should reference a vault key
 * via a future `signingSecretRef` field — for v1 we accept the inline
 * `signingSecretKey` and document this trade-off in the workflows DTO
 * docs.
 */
import { Injectable, Logger } from '@nestjs/common';
import * as crypto from 'crypto';
import {
  StepExecutionContext,
  StepHandler,
  StepResult,
  WorkflowStepType,
} from '../types/step.types';

interface HttpCallConfig {
  url?: string;
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
  headers?: Record<string, string>;
  body?: unknown;
  signingSecretKey?: string;
  /** Override request timeout in milliseconds. Default: 30_000. */
  timeoutMs?: number;
}

const DEFAULT_TIMEOUT_MS = 30_000;
const ALLOWED_METHODS = new Set(['GET', 'POST', 'PUT', 'DELETE']);

/**
 * Reject URLs that would let a TENANT_ADMIN-configured workflow probe
 * or exfiltrate from internal infrastructure (loopback, link-local
 * incl. AWS/GCP IMDS, RFC-1918 private ranges, container DNS suffixes).
 *
 * Throws Error whose `.message` is one of:
 *   - `invalid_url`           → URL fails to parse
 *   - `invalid_url_protocol`  → protocol other than http/https
 *   - `ssrf_blocked`          → blocklisted hostname
 *
 * Callers are expected to catch and translate the message into a
 * step-failure result code; we do NOT crash the worker for a bad URL.
 */
export function assertSafeUrl(raw: string): void {
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    throw new Error('invalid_url');
  }

  const protocol = parsed.protocol.toLowerCase();
  if (protocol !== 'http:' && protocol !== 'https:') {
    throw new Error('invalid_url_protocol');
  }

  const hostname = parsed.hostname.toLowerCase();
  if (!hostname) {
    throw new Error('invalid_url');
  }

  // Strip surrounding brackets from IPv6 literals (URL keeps them off
  // .hostname already, but the `[::1]` literal in the spec is the
  // bracketed form — be defensive against either).
  const bare = hostname.startsWith('[') && hostname.endsWith(']')
    ? hostname.slice(1, -1)
    : hostname;

  if (
    bare === 'localhost' ||
    bare === '::1' ||
    bare === '[::1]' ||
    bare.startsWith('127.') ||
    bare.startsWith('169.254.') ||
    bare.startsWith('10.') ||
    bare.startsWith('192.168.') ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(bare) ||
    bare.endsWith('.internal') ||
    bare.endsWith('.local')
  ) {
    throw new Error('ssrf_blocked');
  }
}

@Injectable()
export class HttpCallStepHandler implements StepHandler {
  readonly type: WorkflowStepType = 'http_call';
  private readonly logger = new Logger(HttpCallStepHandler.name);

  async execute(ctx: StepExecutionContext): Promise<StepResult> {
    const cfg = (ctx.step.config ?? {}) as HttpCallConfig;
    const url = cfg.url;
    if (!url || typeof url !== 'string') {
      return { status: 'failed', error: 'invalid_url' };
    }

    try {
      assertSafeUrl(url);
    } catch (err) {
      const code = (err as Error).message ?? 'invalid_url';
      this.logger.warn(
        `HTTP step ${ctx.step.id} rejected url ${url}: ${code}`,
      );
      return { status: 'failed', error: code };
    }

    const method = (cfg.method ?? 'POST').toUpperCase();
    if (!ALLOWED_METHODS.has(method)) {
      return { status: 'failed', error: `method_not_allowed:${method}` };
    }

    const headers: Record<string, string> = { ...(cfg.headers ?? {}) };
    let bodyString: string | undefined;
    if (method !== 'GET' && cfg.body !== undefined && cfg.body !== null) {
      bodyString = JSON.stringify(cfg.body);
      if (!headers['Content-Type'] && !headers['content-type']) {
        headers['Content-Type'] = 'application/json';
      }
      if (cfg.signingSecretKey) {
        headers['X-Secureline-Signature'] = this.sign(
          bodyString,
          cfg.signingSecretKey,
        );
      }
    }

    const timeout = cfg.timeoutMs && cfg.timeoutMs > 0
      ? cfg.timeoutMs
      : DEFAULT_TIMEOUT_MS;
    const controller = new AbortController();
    const handle = setTimeout(() => controller.abort(), timeout);

    try {
      const fetchFn = (globalThis as any).fetch;
      if (typeof fetchFn !== 'function') {
        return { status: 'failed', error: 'fetch_unavailable' };
      }
      const response = await fetchFn(url, {
        method,
        headers,
        body: bodyString,
        signal: controller.signal,
      });

      const text = await this.safeReadText(response);
      if (!response.ok) {
        return {
          status: 'failed',
          error: `http_${response.status}:${truncate(text, 200)}`,
        };
      }
      return {
        status: 'success',
        output: {
          status: response.status,
          body: truncate(text, 4000),
        },
      };
    } catch (err) {
      const msg = (err as Error).message ?? String(err);
      this.logger.warn(`HTTP step ${ctx.step.id} failed: ${msg}`);
      return { status: 'failed', error: msg };
    } finally {
      clearTimeout(handle);
    }
  }

  private sign(body: string, secret: string): string {
    return (
      'sha256=' +
      crypto.createHmac('sha256', secret).update(body).digest('hex')
    );
  }

  private async safeReadText(res: { text?: () => Promise<string> }): Promise<string> {
    try {
      return (await res.text?.()) ?? '';
    } catch {
      return '';
    }
  }
}

function truncate(s: string, max: number): string {
  if (s.length <= max) return s;
  return s.slice(0, max) + '…';
}
