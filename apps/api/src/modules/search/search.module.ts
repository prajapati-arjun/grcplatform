import { Global, Module, OnModuleInit, Logger } from '@nestjs/common';
import { OpenSearchClientService } from './opensearch-client.service';
import { SearchService } from './search.service';
import { SearchIndexerService } from './search-indexer.service';
import { SearchController } from './search.controller';

// ────────────────────────────────────────────────────────────────
// SearchModule — Global module providing full-text search across
// all GRC entity types via OpenSearch.
//
// Exports:
//   - SearchService         (high-level search & indexing)
//   - SearchIndexerService  (CRUD → index bridge for other modules)
//   - OpenSearchClientService (low-level client, rarely needed directly)
//
// Resilience: If OpenSearch is unavailable the module still starts
// successfully — search returns empty results and indexing is
// silently skipped until connectivity is restored.
// ────────────────────────────────────────────────────────────────

@Global()
@Module({
  controllers: [SearchController],
  providers: [
    OpenSearchClientService,
    SearchService,
    SearchIndexerService,
  ],
  exports: [
    SearchService,
    SearchIndexerService,
    OpenSearchClientService,
  ],
})
export class SearchModule implements OnModuleInit {
  private readonly logger = new Logger(SearchModule.name);

  constructor(private readonly searchService: SearchService) {}

  async onModuleInit(): Promise<void> {
    try {
      await this.searchService.ensureIndices();
      this.logger.log('Search module initialized — indices verified');
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : String(error);
      this.logger.warn(
        `Search module init: index verification failed (${msg}). ` +
          'Search will degrade gracefully until OpenSearch is available.',
      );
    }
  }
}
