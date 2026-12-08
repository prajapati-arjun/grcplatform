import {
  Controller,
  Get,
  Post,
  Query,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiOkResponse,
  ApiBearerAuth,
} from '@nestjs/swagger';
import { SearchService } from './search.service';
import { OpenSearchClientService } from './opensearch-client.service';
import { SearchQueryDto } from './dto/search-query.dto';
import { SearchResultDto, SearchHealthDto } from './dto/search-result.dto';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentTenant } from '../../common/decorators/current-tenant.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { UserRole } from '../../common/guards/roles.guard';

@ApiTags('search')
@ApiBearerAuth('access-token')
@Controller({ path: 'search', version: '1' })
export class SearchController {
  constructor(
    private readonly searchService: SearchService,
    private readonly opensearchClient: OpenSearchClientService,
  ) {}

  // ──────────────────────────────────────────────────────────────
  // GET /search?q=...
  // ──────────────────────────────────────────────────────────────

  @Get()
  @ApiOperation({
    summary: 'Global search across all GRC entity types',
    description:
      'Full-text search across controls, risks, findings, evidence, audits, vendors, and frameworks. ' +
      'Results are scoped to the current tenant and support filtering by entity type, severity, status, and date range.',
  })
  @ApiOkResponse({ type: SearchResultDto, description: 'Search results' })
  async search(
    @Query() query: SearchQueryDto,
    @CurrentTenant() tenantId: string,
  ): Promise<SearchResultDto> {
    return this.searchService.globalSearch(tenantId, query);
  }

  // ──────────────────────────────────────────────────────────────
  // POST /search/reindex
  // ──────────────────────────────────────────────────────────────

  @Post('reindex')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Trigger full reindex of all entities (admin only)',
    description:
      'Recreates all OpenSearch indices and re-indexes all entities for the current tenant. ' +
      'This is a potentially long-running operation.',
  })
  @ApiOkResponse({
    description: 'Reindex result',
    schema: {
      type: 'object',
      properties: {
        success: { type: 'boolean' },
        indicesCreated: { type: 'array', items: { type: 'string' } },
      },
    },
  })
  async reindex(
    @CurrentTenant() tenantId: string,
  ): Promise<{ success: boolean; indicesCreated: string[] }> {
    return this.searchService.reindexAll(tenantId);
  }

  // ──────────────────────────────────────────────────────────────
  // GET /search/health
  // ──────────────────────────────────────────────────────────────

  @Get('health')
  @Public()
  @ApiOperation({
    summary: 'Check OpenSearch health status',
    description: 'Returns cluster availability, status, and index count.',
  })
  @ApiOkResponse({ type: SearchHealthDto })
  async health(): Promise<SearchHealthDto> {
    const health = await this.opensearchClient.healthCheck();

    let indexCount: number | undefined;
    if (health.available) {
      try {
        const client = this.opensearchClient.getClient();
        const { body } = await client.cat.indices({ format: 'json' });
        indexCount = Array.isArray(body) ? body.length : 0;
      } catch {
        indexCount = undefined;
      }
    }

    return {
      available: health.available,
      clusterStatus: health.clusterStatus,
      clusterName: health.clusterName,
      indexCount,
    };
  }
}
