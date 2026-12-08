import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

// ────────────────────────────────────────────────────────────────
// OPA Input / Output shapes
// ────────────────────────────────────────────────────────────────

export interface OpaUserInput {
  id: string;
  tenant_id: string;
  role: string;
  email: string;
  permissions?: string[];
}

export interface OpaResourceInput {
  tenant_id: string;
  type: string;
  id?: string;
  owner_id?: string;
  approver_id?: string;
}

export interface OpaInput {
  user: OpaUserInput;
  resource: OpaResourceInput;
  action: string;
  /** Additional domain-specific fields (evidence, exception, etc.) */
  [key: string]: unknown;
}

export interface OpaResult {
  allow: boolean;
  reason?: string;
  violations?: string[];
  /** Raw OPA response for advanced consumers */
  raw?: Record<string, unknown>;
}

// ────────────────────────────────────────────────────────────────
// Service
// ────────────────────────────────────────────────────────────────

@Injectable()
export class OpaClientService implements OnModuleInit {
  private readonly logger = new Logger(OpaClientService.name);

  /** Base URL of the OPA REST API (e.g. http://localhost:8181) */
  private opaBaseUrl: string;

  /** Maximum time (ms) to wait for an OPA response before falling back */
  private readonly timeoutMs: number;

  /** Track whether OPA is reachable so we can log transitions */
  private opaHealthy = true;

  constructor(private readonly configService: ConfigService) {
    this.opaBaseUrl = this.configService.get<string>('OPA_URL', 'http://localhost:8181');
    // Strip trailing slash for consistency
    this.opaBaseUrl = this.opaBaseUrl.replace(/\/+$/, '');
    this.timeoutMs = parseInt(
      this.configService.get<string>('OPA_TIMEOUT_MS', '3000'),
      10,
    );
  }

  async onModuleInit(): Promise<void> {
    await this.healthCheck();
  }

  // ──────────────────────────────────────────────────────────────
  // Public API
  // ──────────────────────────────────────────────────────────────

  /**
   * Evaluate an OPA policy and return the authorization decision.
   *
   * @param policy  Dot-delimited OPA package path, e.g. `grc/authz`
   * @param input   The input document to send to OPA
   * @returns       `OpaResult` with `allow`, optional `reason` and `violations`
   *
   * On network / timeout errors the method returns `null` so the caller
   * can fall back to a local role-based check.
   */
  async evaluate(policy: string, input: OpaInput): Promise<OpaResult | null> {
    const policyPath = policy.replace(/\./g, '/');
    const url = `${this.opaBaseUrl}/v1/data/${policyPath}`;

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);

      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ input }),
        signal: controller.signal,
      });

      clearTimeout(timer);

      if (!response.ok) {
        this.logger.error(
          `OPA returned HTTP ${response.status} for policy "${policy}"`,
        );
        this.markUnhealthy();
        return null;
      }

      const body = (await response.json()) as { result?: Record<string, unknown> };

      if (!body.result) {
        this.logger.warn(
          `OPA returned no result for policy "${policy}" — policy may not be loaded`,
        );
        return null;
      }

      this.markHealthy();

      return {
        allow: body.result.allow === true,
        reason: (body.result.reason as string) ?? undefined,
        violations: (body.result.violations as string[]) ?? undefined,
        raw: body.result,
      };
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);

      if (this.opaHealthy) {
        // Only log on first failure to avoid log flooding
        this.logger.error(
          `OPA evaluation failed for policy "${policy}": ${message}. ` +
            'Falling back to local role-based authorization.',
        );
      }

      this.markUnhealthy();
      return null;
    }
  }

  // ──────────────────────────────────────────────────────────────
  // Health check
  // ──────────────────────────────────────────────────────────────

  /**
   * Lightweight health probe against OPA's health endpoint.
   * Returns `true` if OPA is reachable.
   */
  async healthCheck(): Promise<boolean> {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 2000);

      const response = await fetch(`${this.opaBaseUrl}/health`, {
        method: 'GET',
        signal: controller.signal,
      });

      clearTimeout(timer);

      const healthy = response.ok;

      if (healthy) {
        this.markHealthy();
        this.logger.log('OPA health check passed — policy engine is available');
      } else {
        this.markUnhealthy();
        this.logger.warn(
          `OPA health check returned HTTP ${response.status} — local role fallback active`,
        );
      }

      return healthy;
    } catch {
      this.markUnhealthy();
      this.logger.warn(
        `OPA is unreachable at ${this.opaBaseUrl} — local role fallback active`,
      );
      return false;
    }
  }

  /**
   * Whether OPA is currently considered healthy (reachable).
   */
  isHealthy(): boolean {
    return this.opaHealthy;
  }

  // ──────────────────────────────────────────────────────────────
  // Internal helpers
  // ──────────────────────────────────────────────────────────────

  private markHealthy(): void {
    if (!this.opaHealthy) {
      this.logger.log('OPA connectivity restored');
    }
    this.opaHealthy = true;
  }

  private markUnhealthy(): void {
    this.opaHealthy = false;
  }
}
