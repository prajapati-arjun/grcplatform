// ────────────────────────────────────────────────────────────────
// OpenSearch Index Mappings for GRC Entity Types
// ────────────────────────────────────────────────────────────────
// Each entity type gets its own index with tenant-scoped documents.
// Naming convention: grc-{entityType}  (e.g. grc-controls)
// ────────────────────────────────────────────────────────────────

/**
 * Shared analysis settings applied to every GRC index.
 * Uses a custom analyzer that combines edge-ngram (for prefix/partial matching)
 * with a standard search analyzer for relevance scoring.
 */
export const SHARED_INDEX_SETTINGS = {
  number_of_shards: 1,
  number_of_replicas: 0, // local dev — bump to 1+ in production
  analysis: {
    analyzer: {
      grc_analyzer: {
        type: 'custom',
        tokenizer: 'standard',
        filter: ['lowercase', 'asciifolding', 'grc_edge_ngram'],
      },
      grc_search_analyzer: {
        type: 'custom',
        tokenizer: 'standard',
        filter: ['lowercase', 'asciifolding'],
      },
    },
    filter: {
      grc_edge_ngram: {
        type: 'edge_ngram',
        min_gram: 2,
        max_gram: 20,
      },
    },
  },
};

/**
 * Common fields present in every GRC index document.
 */
const COMMON_FIELDS = {
  tenantId: { type: 'keyword' },
  entityId: { type: 'keyword' },
  entityType: { type: 'keyword' },
  createdAt: { type: 'date' },
  updatedAt: { type: 'date' },
};

export type EntityType =
  | 'controls'
  | 'risks'
  | 'findings'
  | 'evidence'
  | 'audits'
  | 'vendors'
  | 'frameworks';

export const ALL_ENTITY_TYPES: EntityType[] = [
  'controls',
  'risks',
  'findings',
  'evidence',
  'audits',
  'vendors',
  'frameworks',
];

/**
 * Returns the OpenSearch index name for a given entity type.
 */
export function indexName(entityType: EntityType): string {
  return `grc-${entityType}`;
}

/**
 * Per-entity-type mappings. Each mapping includes the common fields plus
 * entity-specific fields with appropriate analyzers.
 */
export const INDEX_MAPPINGS: Record<EntityType, Record<string, unknown>> = {
  controls: {
    properties: {
      ...COMMON_FIELDS,
      code: { type: 'keyword' },
      title: {
        type: 'text',
        analyzer: 'grc_analyzer',
        search_analyzer: 'grc_search_analyzer',
        fields: { keyword: { type: 'keyword' } },
      },
      description: {
        type: 'text',
        analyzer: 'grc_analyzer',
        search_analyzer: 'grc_search_analyzer',
      },
      category: { type: 'keyword' },
      status: { type: 'keyword' },
      owner: { type: 'keyword' },
      healthScore: { type: 'float' },
    },
  },

  risks: {
    properties: {
      ...COMMON_FIELDS,
      code: { type: 'keyword' },
      title: {
        type: 'text',
        analyzer: 'grc_analyzer',
        search_analyzer: 'grc_search_analyzer',
        fields: { keyword: { type: 'keyword' } },
      },
      description: {
        type: 'text',
        analyzer: 'grc_analyzer',
        search_analyzer: 'grc_search_analyzer',
      },
      category: { type: 'keyword' },
      status: { type: 'keyword' },
      inherentScore: { type: 'float' },
      residualScore: { type: 'float' },
    },
  },

  findings: {
    properties: {
      ...COMMON_FIELDS,
      code: { type: 'keyword' },
      title: {
        type: 'text',
        analyzer: 'grc_analyzer',
        search_analyzer: 'grc_search_analyzer',
        fields: { keyword: { type: 'keyword' } },
      },
      description: {
        type: 'text',
        analyzer: 'grc_analyzer',
        search_analyzer: 'grc_search_analyzer',
      },
      severity: { type: 'keyword' },
      status: { type: 'keyword' },
      auditName: {
        type: 'text',
        analyzer: 'grc_analyzer',
        search_analyzer: 'grc_search_analyzer',
        fields: { keyword: { type: 'keyword' } },
      },
    },
  },

  evidence: {
    properties: {
      ...COMMON_FIELDS,
      name: {
        type: 'text',
        analyzer: 'grc_analyzer',
        search_analyzer: 'grc_search_analyzer',
        fields: { keyword: { type: 'keyword' } },
      },
      description: {
        type: 'text',
        analyzer: 'grc_analyzer',
        search_analyzer: 'grc_search_analyzer',
      },
      classification: { type: 'keyword' },
      status: { type: 'keyword' },
      controlCodes: { type: 'keyword' }, // array of keywords
    },
  },

  audits: {
    properties: {
      ...COMMON_FIELDS,
      name: {
        type: 'text',
        analyzer: 'grc_analyzer',
        search_analyzer: 'grc_search_analyzer',
        fields: { keyword: { type: 'keyword' } },
      },
      type: { type: 'keyword' },
      status: { type: 'keyword' },
      leadAuditor: {
        type: 'text',
        fields: { keyword: { type: 'keyword' } },
      },
      scope: {
        type: 'text',
        analyzer: 'grc_analyzer',
        search_analyzer: 'grc_search_analyzer',
      },
    },
  },

  vendors: {
    properties: {
      ...COMMON_FIELDS,
      name: {
        type: 'text',
        analyzer: 'grc_analyzer',
        search_analyzer: 'grc_search_analyzer',
        fields: { keyword: { type: 'keyword' } },
      },
      description: {
        type: 'text',
        analyzer: 'grc_analyzer',
        search_analyzer: 'grc_search_analyzer',
      },
      tier: { type: 'keyword' },
      status: { type: 'keyword' },
      riskLevel: { type: 'keyword' },
    },
  },

  frameworks: {
    properties: {
      ...COMMON_FIELDS,
      code: { type: 'keyword' },
      name: {
        type: 'text',
        analyzer: 'grc_analyzer',
        search_analyzer: 'grc_search_analyzer',
        fields: { keyword: { type: 'keyword' } },
      },
      version: { type: 'keyword' },
      category: { type: 'keyword' },
      requirementCount: { type: 'integer' },
    },
  },
};
