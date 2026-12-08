import { Body, Controller, Delete, Get, Param, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { IsArray, IsOptional, IsString, ArrayNotEmpty } from 'class-validator';
import { CurrentTenant } from '../../common/decorators/current-tenant.decorator';
import { ApiKeysService } from './api-keys.service';

class CreateApiKeyDto {
  @IsString()
  name!: string;

  @IsOptional()
  @IsArray()
  @ArrayNotEmpty()
  scopes?: string[];
}

@ApiTags('api-keys')
@ApiBearerAuth('access-token')
@Controller({ path: 'api-keys', version: '1' })
export class ApiKeysController {
  constructor(private readonly apiKeysService: ApiKeysService) {}

  @Get()
  @ApiOperation({ summary: 'List API keys for the current tenant' })
  @ApiOkResponse({ description: 'Array of API key metadata (secrets omitted)' })
  list(@CurrentTenant() tenantId: string) {
    return this.apiKeysService.listKeys(tenantId);
  }

  @Post()
  @ApiOperation({ summary: 'Create a new API key — returns the full key once' })
  @ApiOkResponse({ description: 'New API key record including the raw key' })
  create(@CurrentTenant() tenantId: string, @Body() dto: CreateApiKeyDto) {
    return this.apiKeysService.createKey(tenantId, dto.name, dto.scopes ?? []);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Revoke an API key' })
  @ApiOkResponse({ description: '{ revoked: true }' })
  revoke(@CurrentTenant() tenantId: string, @Param('id') id: string) {
    return this.apiKeysService.revokeKey(tenantId, id);
  }
}
