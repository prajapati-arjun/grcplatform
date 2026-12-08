import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { SearchService } from './search.service';
import { EntityType } from './indices/index-mappings';

// ────────────────────────────────────────────────────────────────
// Search Indexer — Bridges CRUD operations with the search index
// ────────────────────────────────────────────────────────────────
// Other modules call `onEntityChange()` after create/update/delete
// operations. The indexer debounces bulk updates to avoid
// hammering OpenSearch on high-frequency writes.
// ────────────────────────────────────────────────────────────────

export type IndexAction = 'create' | 'update' | 'delete';

interface PendingUpdate {
  action: IndexAction;
  entityType: EntityType;
  tenantId: string;
  entityId: string;
  data?: Record<string, unknown>;
  timestamp: number;
}

@Injectable()
export class SearchIndexerService implements OnModuleDestroy {
  private readonly logger = new Logger(SearchIndexerService.name);

  /** Buffer of pending index updates, keyed by `tenantId:entityType:entityId`. */
  private pendingUpdates = new Map<string, PendingUpdate>();

  /** Debounce timer handle. */
  private flushTimer: ReturnType<typeof setTimeout> | null = null;

  /** Debounce window in milliseconds. */
  private readonly debounceMs = 500;

  /** Maximum buffer size before forcing a flush. */
  private readonly maxBufferSize = 100;

  constructor(private readonly searchService: SearchService) {}

  async onModuleDestroy(): Promise<void> {
    // Flush any remaining updates before shutdown
    await this.flush();
  }

  // ──────────────────────────────────────────────────────────────
  // Public API
  // ──────────────────────────────────────────────────────────────

  /**
   * Called by other services after a CRUD operation to keep the
   * search index in sync.
   *
   * @param action    The CRUD action performed
   * @param entityType  GRC entity type (controls, risks, etc.)
   * @param tenantId    The tenant that owns the entity
   * @param entityId    Unique entity identifier
   * @param data        Entity data to index (not needed for deletes)
   */
  async onEntityChange(
    action: IndexAction,
    entityType: EntityType,
    tenantId: string,
    entityId: string,
    data?: Record<string, unknown>,
  ): Promise<void> {
    const key = `${tenantId}:${entityType}:${entityId}`;

    this.pendingUpdates.set(key, {
      action,
      entityType,
      tenantId,
      entityId,
      data,
      timestamp: Date.now(),
    });

    // Force flush if buffer is large
    if (this.pendingUpdates.size >= this.maxBufferSize) {
      await this.flush();
      return;
    }

    // Otherwise debounce
    this.scheduleFlush();
  }

  /**
   * Immediately process an entity change without debouncing.
   * Use for critical updates that must be searchable immediately.
   */
  async onEntityChangeImmediate(
    action: IndexAction,
    entityType: EntityType,
    tenantId: string,
    entityId: string,
    data?: Record<string, unknown>,
  ): Promise<boolean> {
    try {
      if (action === 'delete') {
        return await this.searchService.removeEntity(tenantId, entityType, entityId);
      }

      if (!data) {
        this.logger.warn(
          `No data provided for ${action} on ${entityType}/${entityId} — skipping`,
        );
        return false;
      }

      return await this.searchService.indexEntity(
        tenantId,
        entityType,
        entityId,
        data,
      );
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : String(error);
      this.logger.error(
        `Immediate index ${action} failed for ${entityType}/${entityId}: ${msg}`,
      );
      return false;
    }
  }

  // ──────────────────────────────────────────────────────────────
  // Flush / debounce
  // ──────────────────────────────────────────────────────────────

  /**
   * Process all buffered updates. Groups by tenant + entity type
   * and uses bulk operations where possible.
   */
  async flush(): Promise<void> {
    if (this.flushTimer) {
      clearTimeout(this.flushTimer);
      this.flushTimer = null;
    }

    if (this.pendingUpdates.size === 0) return;

    const updates = Array.from(this.pendingUpdates.values());
    this.pendingUpdates.clear();

    this.logger.debug(`Flushing ${updates.length} search index update(s)`);

    // Separate deletes from upserts
    const deletes = updates.filter((u) => u.action === 'delete');
    const upserts = updates.filter((u) => u.action !== 'delete');

    // Process deletes individually (they're typically low volume)
    for (const del of deletes) {
      try {
        await this.searchService.removeEntity(
          del.tenantId,
          del.entityType,
          del.entityId,
        );
      } catch (error: unknown) {
        const msg = error instanceof Error ? error.message : String(error);
        this.logger.error(
          `Failed to delete ${del.entityType}/${del.entityId} from index: ${msg}`,
        );
      }
    }

    // Group upserts by tenant + entity type for bulk indexing
    const grouped = new Map<string, PendingUpdate[]>();
    for (const upsert of upserts) {
      const groupKey = `${upsert.tenantId}:${upsert.entityType}`;
      const group = grouped.get(groupKey) ?? [];
      group.push(upsert);
      grouped.set(groupKey, group);
    }

    for (const [, group] of grouped) {
      if (group.length === 0) continue;

      const { tenantId, entityType } = group[0];

      if (group.length === 1 && group[0].data) {
        // Single entity — use direct index
        try {
          await this.searchService.indexEntity(
            tenantId,
            entityType,
            group[0].entityId,
            group[0].data,
          );
        } catch (error: unknown) {
          const msg = error instanceof Error ? error.message : String(error);
          this.logger.error(
            `Failed to index ${entityType}/${group[0].entityId}: ${msg}`,
          );
        }
      } else {
        // Multiple entities — bulk index
        const entities = group
          .filter((u) => u.data)
          .map((u) => ({
            id: u.entityId,
            data: u.data as Record<string, unknown>,
          }));

        if (entities.length > 0) {
          try {
            const result = await this.searchService.bulkIndex(
              tenantId,
              entityType,
              entities,
            );
            if (result.errors > 0) {
              this.logger.warn(
                `Bulk index of ${entityType}: ${result.errors}/${entities.length} failed`,
              );
            }
          } catch (error: unknown) {
            const msg = error instanceof Error ? error.message : String(error);
            this.logger.error(
              `Bulk index failed for ${entityType}: ${msg}`,
            );
          }
        }
      }
    }
  }

  private scheduleFlush(): void {
    if (this.flushTimer) return; // Already scheduled
    this.flushTimer = setTimeout(() => {
      this.flush().catch((err) => {
        const msg = err instanceof Error ? err.message : String(err);
        this.logger.error(`Scheduled flush failed: ${msg}`);
      });
    }, this.debounceMs);
  }
}
