import { Controller, Get } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentTenant } from '../../common/decorators/current-tenant.decorator';
import { CurrentUser, CurrentUserPayload } from '../../common/decorators/current-user.decorator';
import { MyWorkService } from './my-work.service';

@ApiTags('my-work')
@ApiBearerAuth('access-token')
@Controller({ path: 'my-work', version: '1' })
export class MyWorkController {
  constructor(private readonly myWorkService: MyWorkService) {}

  @Get()
  @ApiOperation({ summary: 'Get current user action queue and counts' })
  @ApiOkResponse({ description: 'My work aggregated payload' })
  getMyWork(
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.myWorkService.getMyWork(tenantId, user.id);
  }
}
