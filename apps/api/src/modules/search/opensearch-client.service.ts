import { Injectable, Logger, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Client } from '@opensearch-project/opensearch';

// ────────────────────────────────────────────────────────────────
// Low-level OpenSearch client wrapper
// ────────────────────────────────────────────────────────────────
// Provides thin methods around the OpenSearch JS client with
// graceful degradation — if OpenSearch is unreachable the methods
// return safe fallback values instead of throwing.
// ────────────────────────────────────────────────────────────────

@Injectable()
export class OpenSearchClientService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(OpenSearchClientService.name);
  private client: Client;
  private healthy = false;

  constructor(private readonly configService: ConfigService) {
    const url = this.configService.get<string>('OPENSEARCH_URL', 'http://localhost:9200');
    const username = this.configService.get<string>('OPENSEARCH_USERNAME', '');
    const password = this.configService.get<string>('OPENSEARCH_PASSWORD', '');

    const auth =
      username && password ? { username, password } : undefined;

    this.client = new Client({
      node: url,
      auth,
      ssl: {
        // Allow self-signed certs in local dev
        rejectUnauthorized: false,
      },
      // Keep connections alive for reuse
      requestTimeout: 10_000,
      maxRetries: 2,
    });
  }

  // ──────────────────────────────────────────────────────────────
  // Lifecycle
  // ──────────────────────────────────────────────────────────────

  async onModuleInit(): Promise<void> {
    await this.healthCheck();
  }

  async onModuleDestroy(): Promise<void> {
    try {
      await this.client.close();
      this.logger.log('OpenSearch client connection closed');
    } catch {
      // Swallow — shutting down anyway
    }
  }

  // ──────────────────────────────────────────────────────────────
  // Health
  // ──────────────────────────────────────────────────────────────

  async healthCheck(): Promise<{
    available: boolean;
    clusterStatus: string;
    clusterName?: string;
  }> {
    try {
      const { body } = await this.client.cluster.health();
      this.markHealthy();
      this.logger.log(
        `OpenSearch cluster "${body.cluster_name}" is ${body.status}`,
      );
      return {
        available: true,
        clusterStatus: body.status as string,
        clusterName: body.cluster_name as string,
      };
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : String(error);
      if (this.healthy) {
        this.logger.warn(`OpenSearch is unreachable: ${msg}`);
      }
      this.markUnhealthy();
      return { available: false, clusterStatus: 'unavailable' };
    }
  }

  isHealthy(): boolean {
    return this.healthy;
  }

  /** Expose underlying client for advanced usage (prefer typed methods). */
  getClient(): Client {
    return this.client;
  }

  // ──────────────────────────────────────────────────────────────
  // Index management
  // ──────────────────────────────────────────────────────────────

  async createIndex(
    index: string,
    settings: Record<string, unknown>,
    mappings: Record<string, unknown>,
  ): Promise<boolean> {
    try {
      const { body: exists } = await this.client.indices.exists({ index });
      if (exists) {
        this.logger.debug(`Index "${index}" already exists — skipping creation`);
        return true;
      }

      await this.client.indices.create({
        index,
        body: { settings, mappings },
      });
      this.logger.log(`Index "${index}" created`);
      return true;
    } catch (error: unknown) {
      this.logError('createIndex', error);
      return false;
    }
  }

  async deleteIndex(index: string): Promise<boolean> {
    try {
      const { body: exists } = await this.client.indices.exists({ index });
      if (!exists) {
        this.logger.debug(`Index "${index}" does not exist — nothing to delete`);
        return true;
      }
      await this.client.indices.delete({ index });
      this.logger.log(`Index "${index}" deleted`);
      return true;
    } catch (error: unknown) {
      this.logError('deleteIndex', error);
      return false;
    }
  }

  // ──────────────────────────────────────────────────────────────
  // Document operations
  // ──────────────────────────────────────────────────────────────

  async index(
    indexName: string,
    id: string,
    document: Record<string, unknown>,
  ): Promise<boolean> {
    try {
      await this.client.index({
        index: indexName,
        id,
        body: document,
        refresh: 'wait_for',
      });
      return true;
    } catch (error: unknown) {
      this.logError('index', error);
      return false;
    }
  }

  async search(
    indices: string | string[],
    body: Record<string, unknown>,
  ): Promise<{
    hits: Array<{
      _index: string;
      _id: string;
      _score: number;
      _source: Record<string, unknown>;
      highlight?: Record<string, string[]>;
    }>;
    total: number;
    took: number;
  } | null> {
    try {
      const { body: result } = await this.client.search({
        index: Array.isArray(indices) ? indices.join(',') : indices,
        body,
      });

      const totalValue = result.hits.total;
      const total =
        typeof totalValue === 'number' ? totalValue : (totalValue as { value: number }).value;

      return {
        hits: (result.hits.hits ?? []).map((hit: Record<string, unknown>) => ({
          _index: hit._index as string,
          _id: hit._id as string,
          _score: (hit._score as number) ?? 0,
          _source: hit._source as Record<string, unknown>,
          highlight: hit.highlight as Record<string, string[]> | undefined,
        })),
        total,
        took: result.took as number,
      };
    } catch (error: unknown) {
      this.logError('search', error);
      return null;
    }
  }

  async bulk(operations: Array<Record<string, unknown>>): Promise<{
    success: boolean;
    errors: number;
    took: number;
  }> {
    if (operations.length === 0) {
      return { success: true, errors: 0, took: 0 };
    }

    try {
      const { body: result } = await this.client.bulk({
        body: operations,
        refresh: 'wait_for',
      });

      const errorCount = result.errors
        ? (result.items as Array<Record<string, { error?: unknown }>>).filter(
            (item: Record<string, { error?: unknown }>) => {
              const action = Object.values(item)[0];
              return action?.error;
            },
          ).length
        : 0;

      if (errorCount > 0) {
        this.logger.warn(`Bulk operation completed with ${errorCount} error(s)`);
      }

      return {
        success: !result.errors,
        errors: errorCount,
        took: result.took as number,
      };
    } catch (error: unknown) {
      this.logError('bulk', error);
      return { success: false, errors: operations.length / 2, took: 0 };
    }
  }

  async deleteByQuery(
    index: string,
    query: Record<string, unknown>,
  ): Promise<{ deleted: number }> {
    try {
      const { body: result } = await this.client.deleteByQuery({
        index,
        body: { query },
        refresh: true,
      });
      return { deleted: (result.deleted as number) ?? 0 };
    } catch (error: unknown) {
      this.logError('deleteByQuery', error);
      return { deleted: 0 };
    }
  }

  // ──────────────────────────────────────────────────────────────
  // Internal helpers
  // ──────────────────────────────────────────────────────────────

  private markHealthy(): void {
    if (!this.healthy) {
      this.logger.log('OpenSearch connectivity restored');
    }
    this.healthy = true;
  }

  private markUnhealthy(): void {
    this.healthy = false;
  }

  private logError(operation: string, error: unknown): void {
    const msg = error instanceof Error ? error.message : String(error);
    this.logger.error(`OpenSearch ${operation} failed: ${msg}`);
    this.markUnhealthy();
  }
}
