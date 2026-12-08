import { Body, Controller, Get, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentTenant } from '../../common/decorators/current-tenant.decorator';
import { CurrentUser, CurrentUserPayload } from '../../common/decorators/current-user.decorator';
import { UpdatePreferencesDto } from './dto/update-preferences.dto';
import { UserPreferencesService } from './user-preferences.service';

@ApiTags('notifications')
@ApiBearerAuth('access-token')
@Controller({ path: 'notifications', version: '1' })
export class UserPreferencesController {
  constructor(private readonly userPreferencesService: UserPreferencesService) {}

  @Get('preferences')
  @ApiOperation({ summary: "List current user's notification preferences" })
  getPreferences(
    @CurrentUser() user: CurrentUserPayload,
    @CurrentTenant() tenantId: string,
  ) {
    return this.userPreferencesService.getPreferences(user.id, tenantId);
  }

  @Put('preferences')
  @ApiOperation({ summary: "Bulk replace current user's notification preferences" })
  replacePreferences(
    @CurrentUser() user: CurrentUserPayload,
    @CurrentTenant() tenantId: string,
    @Body() dto: UpdatePreferencesDto,
  ) {
    return this.userPreferencesService.replacePreferences(user.id, tenantId, dto.preferences);
  }

  @Get('event-catalogue')
  @ApiOperation({ summary: 'List notification event catalogue with default channels' })
  getEventCatalogue(@CurrentTenant() tenantId: string) {
    return this.userPreferencesService.getEventCatalogue(tenantId);
  }
}
