import { Body, Controller, Get, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { IsInt, IsOptional, IsString, Min } from 'class-validator';
import { CurrentTenant } from '../../common/decorators/current-tenant.decorator';
import { SettingsService } from './settings.service';

class UpdateSettingsDto {
  @IsOptional()
  @IsString()
  workspaceName?: string;

  @IsOptional()
  @IsString()
  timezone?: string;

  @IsOptional()
  @IsString()
  dateFormat?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  dataRetentionDays?: number;
}

@ApiTags('settings')
@ApiBearerAuth('access-token')
@Controller({ path: 'settings', version: '1' })
export class SettingsController {
  constructor(private readonly settingsService: SettingsService) {}

  @Get()
  @ApiOperation({ summary: 'Get tenant workspace settings' })
  @ApiOkResponse({ description: 'Tenant settings payload' })
  getSettings(@CurrentTenant() tenantId: string) {
    return this.settingsService.getSettings(tenantId);
  }

  @Put()
  @ApiOperation({ summary: 'Update tenant workspace settings' })
  @ApiOkResponse({ description: 'Updated tenant settings payload' })
  updateSettings(
    @CurrentTenant() tenantId: string,
    @Body() dto: UpdateSettingsDto,
  ) {
    return this.settingsService.updateSettings(tenantId, dto);
  }

  @Get('integrations')
  @ApiOperation({ summary: 'Get integration settings summary' })
  @ApiOkResponse({ description: 'Integration settings summary' })
  getIntegrationSettings(@CurrentTenant() tenantId: string) {
    return this.settingsService.getIntegrationSettings(tenantId);
  }
}
