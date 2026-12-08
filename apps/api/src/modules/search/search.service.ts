import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { OpenSearchClientService } from './opensearch-client.service';
import {
  EntityType,
  ALL_ENTITY_TYPES,
  INDEX_MAPPINGS,
  SHARED_INDEX_SETTINGS,
  indexName,
} from './indices/index-mappings';
import { SearchQueryDto, SearchSortBy } from './dto/search-query.dto';
import {
  SearchResultDto,
  SearchResultItem,
  SearchResultMeta,
} from './dto/search-result.dto';

// ────────────────────────────────────────────────────────────────
// High-level search service
// ────────────────────────────────────────────────────────────────
// Provides business-level operations: global search, entity
// indexing, bulk operations, and full reindex.  All operations
// are tenant-scoped and degrade gracefully when OpenSearch is
// unavailable (returning empty results, not errors).
// ────────────────────────────────────────────────────────────────

/** Maps entity types → their primary text fields for multi_match queries. */
const SEARCHABLE_FIELDS: Record<EntityType, string[]> = {
  controls: ['title^3', 'description', 'code^2', 'category', 'owner'],
  risks: ['title^3', 'description', 'code^2', 'category'],
  findings: ['title^3', 'description', 'code^2', 'auditName'],
  evidence: ['name^3', 'description', 'controlCodes'],
  audits: ['name^3', 'scope', 'leadAuditor', 'type'],
  vendors: ['name^3', 'description', 'tier'],
  frameworks: ['name^3', 'code^2', 'version', 'category'],
};

/** Maps entity types → the field used as title in search results. */
const TITLE_FIELD: Record<EntityType, string> = {
  controls: 'title',
  risks: 'title',
  findings: 'title',
  evidence: 'name',
  audits: 'name',
  vendors: 'name',
  frameworks: 'name',
};

/** Maps entity types → their front-end route prefix. */
const URL_PREFIX: Record<EntityType, string> = {
  controls: '/controls',
  risks: '/risks',
  findings: '/findings',
  evidence: '/evidence',
  audits: '/audits',
  vendors: '/vendors',
  frameworks: '/frameworks',
};

@Injectable()
export class SearchService {
  private readonly logger = new Logger(SearchService.name);

  constructor(
    private readonly opensearch: OpenSearchClientService,
    private readonly prisma: PrismaService,
  ) {}

  // ──────────────────────────────────────────────────────────────
  // Global search
  // ──────────────────────────────────────────────────────────────

  async globalSearch(
    tenantId: string,
    dto: SearchQueryDto,
  ): Promise<SearchResultDto> {
    // LAUNCH_CHECKLIST A18 — when OpenSearch is down, fall back to a
    // Postgres ILIKE scan across the canonical searchable tables.
    // Slower + no fuzzy/ranking, but the UI degrades gracefully
    // instead of going silently empty (the worst possible failure
    // mode for a search box — users assume their data is gone).
    if (!this.opensearch.isHealthy()) {
      this.logger.warn(
        'OpenSearch unavailable — falling back to Postgres ILIKE search',
      );
      return this.postgresFallbackSearch(tenantId, dto);
    }

    const targetTypes: EntityType[] =
      dto.type && dto.type.length > 0 ? dto.type : ALL_ENTITY_TYPES;

    const indices = targetTypes.map(indexName);
    const page = dto.page ?? 1;
    const limit = dto.limit ?? 20;
    const from = (page - 1) * limit;

    // Collect all searchable fields across targeted entity types
    const fields = Array.from(
      new Set(targetTypes.flatMap((t) => SEARCHABLE_FIELDS[t])),
    );

    // Build query
    const must: Record<string, unknown>[] = [
      {
        multi_match: {
          query: dto.q,
          fields,
          type: 'best_fields',
          fuzziness: 'AUTO',
          prefix_length: 1,
        },
      },
    ];

    const filter: Record<string, unknown>[] = [
      { term: { tenantId } },
    ];

    // Optional filters
    if (dto.severity && dto.severity.length > 0) {
      filter.push({ terms: { severity: dto.severity } });
    }
    if (dto.status && dto.status.length > 0) {
      filter.push({ terms: { status: dto.status } });
    }
    if (dto.dateFrom || dto.dateTo) {
      const range: Record<string, string> = {};
      if (dto.dateFrom) range.gte = dto.dateFrom;
      if (dto.dateTo) range.lte = dto.dateTo;
      filter.push({ range: { updatedAt: range } });
    }

    // Sorting
    const sort = this.buildSort(dto.sort);

    // Highlight config
    const highlight = {
      pre_tags: ['<mark>'],
      post_tags: ['</mark>'],
      fields: {
        title: { number_of_fragments: 1 },
        name: { number_of_fragments: 1 },
        description: { number_of_fragments: 2, fragment_size: 150 },
        scope: { number_of_fragments: 1 },
      },
    };

    const body: Record<string, unknown> = {
      query: {
        bool: { must, filter },
      },
      from,
      size: limit,
      sort,
      highlight,
      _source: true,
    };

    const result = await this.opensearch.search(indices, body);

    if (!result) {
      // OpenSearch was healthy when we checked but the actual search
      // call failed. Fall back rather than return empty so a flaky
      // node doesn't blank the UI mid-session.
      this.logger.warn('OpenSearch search call failed — using Postgres fallback');
      return this.postgresFallbackSearch(tenantId, dto);
    }

    const data: SearchResultItem[] = result.hits.map((hit) => {
      const source = hit._source;
      const entityType = (source.entityType as EntityType) ?? this.inferEntityType(hit._index);
      const titleField = TITLE_FIELD[entityType] ?? 'title';

      return {
        entityType,
        entityId: (source.entityId as string) ?? hit._id,
        title: (source[titleField] as string) ?? 'Untitled',
        description: (source.description as string) ?? undefined,
        score: hit._score,
        url: `${URL_PREFIX[entityType] ?? ''}/${source.entityId ?? hit._id}`,
        status: (source.status as string) ?? undefined,
        highlights: hit.highlight,
      };
    });

    const total = result.total;
    const totalPages = Math.ceil(total / limit);

    const meta: SearchResultMeta = {
      page,
      limit,
      total,
      totalPages,
      hasNextPage: page < totalPages,
      hasPreviousPage: page > 1,
      took: result.took,
    };

    return { data, meta };
  }

  // ──────────────────────────────────────────────────────────────
  // Indexing operations
  // ──────────────────────────────────────────────────────────────

  async indexEntity(
    tenantId: string,
    entityType: EntityType,
    entityId: string,
    data: Record<string, unknown>,
  ): Promise<boolean> {
    if (!this.opensearch.isHealthy()) {
      this.logger.warn(
        `Skipping index of ${entityType}/${entityId} — OpenSearch unavailable`,
      );
      return false;
    }

    const document: Record<string, unknown> = {
      ...data,
      tenantId,
      entityId,
      entityType,
      updatedAt: new Date().toISOString(),
    };

    if (!document.createdAt) {
      document.createdAt = document.updatedAt;
    }

    const docId = `${tenantId}_${entityType}_${entityId}`;
    return this.opensearch.index(indexName(entityType), docId, document);
  }

  async bulkIndex(
    tenantId: string,
    entityType: EntityType,
    entities: Array<{ id: string; data: Record<string, unknown> }>,
  ): Promise<{ success: boolean; errors: number }> {
    if (!this.opensearch.isHealthy()) {
      this.logger.warn(
        `Skipping bulk index of ${entities.length} ${entityType} docs — OpenSearch unavailable`,
      );
      return { success: false, errors: entities.length };
    }

    const idx = indexName(entityType);
    const now = new Date().toISOString();

    const operations: Array<Record<string, unknown>> = [];
    for (const entity of entities) {
      const docId = `${tenantId}_${entityType}_${entity.id}`;
      operations.push({ index: { _index: idx, _id: docId } });
      operations.push({
        ...entity.data,
        tenantId,
        entityId: entity.id,
        entityType,
        updatedAt: now,
        createdAt: (entity.data.createdAt as string) ?? now,
      });
    }

    const result = await this.opensearch.bulk(operations);
    return { success: result.success, errors: result.errors };
  }

  async removeEntity(
    tenantId: string,
    entityType: EntityType,
    entityId: string,
  ): Promise<boolean> {
    if (!this.opensearch.isHealthy()) {
      this.logger.warn(
        `Skipping removal of ${entityType}/${entityId} — OpenSearch unavailable`,
      );
      return false;
    }

    const result = await this.opensearch.deleteByQuery(indexName(entityType), {
      bool: {
        filter: [
          { term: { tenantId } },
          { term: { entityId } },
        ],
      },
    });

    return result.deleted > 0;
  }

  // ──────────────────────────────────────────────────────────────
  // Reindex
  // ──────────────────────────────────────────────────────────────

  /**
   * Full reindex of all entities for a tenant.
   *
   * NOTE: This is a placeholder that creates/ensures indices exist.
   * In a production implementation this would iterate over all DB
   * entities via Prisma and bulk-index them. The actual data
   * fetching is intentionally left to the caller (or a Temporal
   * workflow) to avoid circular module dependencies.
   */
  async reindexAll(tenantId: string): Promise<{
    success: boolean;
    indicesCreated: string[];
  }> {
    this.logger.log(`Starting full reindex for tenant ${tenantId}`);

    const indicesCreated: string[] = [];

    for (const entityType of ALL_ENTITY_TYPES) {
      const idx = indexName(entityType);
      const mappings = INDEX_MAPPINGS[entityType];

      // Delete and recreate the index for a clean slate
      await this.opensearch.deleteIndex(idx);
      const created = await this.opensearch.createIndex(
        idx,
        SHARED_INDEX_SETTINGS,
        mappings,
      );

      if (created) {
        indicesCreated.push(idx);
      }
    }

    this.logger.log(
      `Reindex for tenant ${tenantId} — ${indicesCreated.length} indices created`,
    );

    return { success: indicesCreated.length === ALL_ENTITY_TYPES.length, indicesCreated };
  }

  /**
   * Ensure all GRC indices exist with correct mappings.
   * Called on module init — non-destructive (skips existing indices).
   */
  async ensureIndices(): Promise<void> {
    if (!this.opensearch.isHealthy()) {
      this.logger.warn('OpenSearch unavailable — skipping index creation');
      return;
    }

    for (const entityType of ALL_ENTITY_TYPES) {
      await this.opensearch.createIndex(
        indexName(entityType),
        SHARED_INDEX_SETTINGS,
        INDEX_MAPPINGS[entityType],
      );
    }
  }

  // ──────────────────────────────────────────────────────────────
  // Private helpers
  // ──────────────────────────────────────────────────────────────

  private buildSort(
    sortBy?: SearchSortBy,
  ): Array<Record<string, unknown> | string> {
    // The OpenSearch `sort` clause accepts either a shorthand string
    // (`'_score'`) or a per-field object (`{ field: { order } }`).
    // Typing the return as a union of both keeps the heterogenous
    // arrays below type-safe without widening to `any`.
    switch (sortBy) {
      case SearchSortBy.DATE:
        return [{ updatedAt: { order: 'desc' } }, '_score'];
      case SearchSortBy.NAME:
        // Use .keyword sub-field for exact sorting
        return [
          { 'title.keyword': { order: 'asc', unmapped_type: 'keyword' } },
          { 'name.keyword': { order: 'asc', unmapped_type: 'keyword' } },
          '_score',
        ];
      case SearchSortBy.RELEVANCE:
      default:
        return ['_score', { updatedAt: { order: 'desc' } }];
    }
  }

  private inferEntityType(indexStr: string): EntityType {
    // Index names follow the pattern "grc-{entityType}"
    const type = indexStr.replace(/^grc-/, '') as EntityType;
    return ALL_ENTITY_TYPES.includes(type) ? type : 'controls';
  }

  private emptyResult(dto: SearchQueryDto): SearchResultDto {
    return {
      data: [],
      meta: {
        page: dto.page ?? 1,
        limit: dto.limit ?? 20,
        total: 0,
        totalPages: 0,
        hasNextPage: false,
        hasPreviousPage: false,
        took: 0,
      },
    };
  }

  // ──────────────────────────────────────────────────────────────
  // Postgres ILIKE fallback (LAUNCH_CHECKLIST A18)
  // ──────────────────────────────────────────────────────────────
  //
  // Trade-offs vs OpenSearch:
  //   - No fuzzy match / typo tolerance — exact substring only
  //   - No relevance scoring — results sorted by `updated_at desc`
  //   - No highlight fragments — UI shows the row but not the match position
  //   - No cross-entity ranking — each entity type is queried separately
  //     and slices are concatenated (so 7 entities × 3 hits each, not
  //     "top 20 across everything")
  //   - Per-entity query budget is `limit / type_count` so a 20-result
  //     request becomes ~3 per entity. Good-enough for the "I just want
  //     to find that one control I named XYZ" use case.
  //
  // RLS is in force on every table queried below, so the explicit
  // `tenant_id` filter is belt-and-braces.

  private async postgresFallbackSearch(
    tenantId: string,
    dto: SearchQueryDto,
  ): Promise<SearchResultDto> {
    const startedAt = Date.now();
    const targetTypes: EntityType[] =
      dto.type && dto.type.length > 0 ? dto.type : ALL_ENTITY_TYPES;
    const limit = dto.limit ?? 20;
    const page = dto.page ?? 1;
    // Each entity type gets a fair slice of the global limit. Round up
    // so a small `limit` (say 5 with 7 entity types) still pulls at
    // least one row per entity.
    const perType = Math.max(1, Math.ceil(limit / targetTypes.length));
    const needle = dto.q.trim();

    if (needle.length === 0) {
      return this.emptyResult(dto);
    }

    const results: SearchResultItem[] = [];
    for (const type of targetTypes) {
      try {
        const items = await this.fallbackForEntity(
          tenantId,
          type,
          needle,
          perType,
        );
        results.push(...items);
      } catch (err) {
        // A bad query against one table shouldn't blank all results.
        this.logger.warn(
          `Postgres fallback for ${type} failed: ${(err as Error).message}`,
        );
      }
    }

    // Truncate + paginate the merged set client-side. We over-fetched
    // per-type and the user only sees `limit` items per page anyway.
    const from = (page - 1) * limit;
    const sliced = results.slice(from, from + limit);
    const total = results.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));

    return {
      data: sliced,
      meta: {
        page,
        limit,
        total,
        totalPages,
        hasNextPage: page < totalPages,
        hasPreviousPage: page > 1,
        took: Date.now() - startedAt,
      },
    };
  }

  /**
   * Per-entity dispatch. Each branch knows the entity's column names
   * (snake_case in DB, exposed as snake_case on the Prisma client too
   * because we use @map throughout). The returned items use the same
   * SearchResultItem shape as the OpenSearch path.
   */
  private async fallbackForEntity(
    tenantId: string,
    type: EntityType,
    needle: string,
    take: number,
  ): Promise<SearchResultItem[]> {
    const contains = { contains: needle, mode: 'insensitive' as const };

    switch (type) {
      case 'controls': {
        const rows = await this.prisma.control.findMany({
          where: {
            tenant_id: tenantId,
            OR: [
              { title: contains },
              { code: contains },
              { description: contains },
              { category: contains },
            ],
          },
          select: { id: true, title: true, description: true, status: true, updated_at: true },
          orderBy: { updated_at: 'desc' },
          take,
        });
        return rows.map((r) => ({
          entityType: 'controls',
          entityId: r.id,
          title: r.title,
          description: r.description ?? undefined,
          score: 0,
          url: `${URL_PREFIX.controls}/${r.id}`,
          status: r.status,
        }));
      }

      case 'risks': {
        const rows = await this.prisma.risk.findMany({
          where: {
            tenant_id: tenantId,
            OR: [
              { title: contains },
              { code: contains },
              { description: contains },
              { category: contains },
            ],
          },
          select: { id: true, title: true, description: true, status: true, updated_at: true },
          orderBy: { updated_at: 'desc' },
          take,
        });
        return rows.map((r) => ({
          entityType: 'risks',
          entityId: r.id,
          title: r.title,
          description: r.description ?? undefined,
          score: 0,
          url: `${URL_PREFIX.risks}/${r.id}`,
          status: r.status,
        }));
      }

      case 'findings': {
        const rows = await this.prisma.finding.findMany({
          where: {
            tenant_id: tenantId,
            OR: [{ title: contains }, { description: contains }],
          },
          select: { id: true, title: true, description: true, status: true, updated_at: true },
          orderBy: { updated_at: 'desc' },
          take,
        });
        return rows.map((r) => ({
          entityType: 'findings',
          entityId: r.id,
          title: r.title,
          description: r.description ?? undefined,
          score: 0,
          url: `${URL_PREFIX.findings}/${r.id}`,
          status: r.status,
        }));
      }

      case 'evidence': {
        const rows = await this.prisma.evidenceItem.findMany({
          where: {
            tenant_id: tenantId,
            OR: [{ name: contains }, { description: contains }],
          },
          select: { id: true, name: true, description: true, review_status: true, updated_at: true },
          orderBy: { updated_at: 'desc' },
          take,
        });
        return rows.map((r) => ({
          entityType: 'evidence',
          entityId: r.id,
          title: r.name,
          description: r.description ?? undefined,
          score: 0,
          url: `${URL_PREFIX.evidence}/${r.id}`,
          status: r.review_status,
        }));
      }

      case 'audits': {
        const rows = await this.prisma.audit.findMany({
          where: {
            tenant_id: tenantId,
            OR: [{ title: contains }, { code: contains }, { description: contains }],
          },
          select: { id: true, title: true, description: true, status: true, updated_at: true },
          orderBy: { updated_at: 'desc' },
          take,
        });
        return rows.map((r) => ({
          entityType: 'audits',
          entityId: r.id,
          title: r.title,
          description: r.description ?? undefined,
          score: 0,
          url: `${URL_PREFIX.audits}/${r.id}`,
          status: r.status,
        }));
      }

      case 'vendors': {
        const rows = await this.prisma.vendor.findMany({
          where: {
            tenant_id: tenantId,
            OR: [{ name: contains }, { description: contains }, { category: contains }],
          },
          select: { id: true, name: true, description: true, status: true, updated_at: true },
          orderBy: { updated_at: 'desc' },
          take,
        });
        return rows.map((r) => ({
          entityType: 'vendors',
          entityId: r.id,
          title: r.name,
          description: r.description ?? undefined,
          score: 0,
          url: `${URL_PREFIX.vendors}/${r.id}`,
          status: r.status,
        }));
      }

      case 'frameworks': {
        // Frameworks are partly global (tenant_id=null). Surface both
        // the tenant's own custom frameworks AND the system ones.
        const rows = await this.prisma.framework.findMany({
          where: {
            OR: [
              { tenant_id: tenantId },
              { is_global: true },
            ],
            AND: {
              OR: [
                { name: contains },
                { code: contains },
                { description: contains },
                { category: contains },
              ],
            },
          },
          select: { id: true, name: true, description: true, updated_at: true },
          orderBy: { updated_at: 'desc' },
          take,
        });
        return rows.map((r) => ({
          entityType: 'frameworks',
          entityId: r.id,
          title: r.name,
          description: r.description ?? undefined,
          score: 0,
          url: `${URL_PREFIX.frameworks}/${r.id}`,
          status: undefined,
        }));
      }
    }
  }
}
