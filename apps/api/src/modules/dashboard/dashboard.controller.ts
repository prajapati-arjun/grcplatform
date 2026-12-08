import { Controller, Get } from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiOkResponse,
  ApiBearerAuth,
} from '@nestjs/swagger';
import { DashboardService } from './dashboard.service';
import { CurrentUser, CurrentUserPayload } from '../../common/decorators/current-user.decorator';
import { CurrentTenant } from '../../common/decorators/current-tenant.decorator';

@ApiTags('dashboard')
@ApiBearerAuth('access-token')
@Controller({ path: 'dashboard', version: '1' })
export class DashboardController {
  constructor(private readonly dashboardService: DashboardService) {}

  @Get('executive')
  @ApiOperation({
    summary: 'Executive dashboard',
    description:
      'Returns compliance readiness by framework, open findings by severity, risk summary, overdue items, and exception counts',
  })
  @ApiOkResponse({ description: 'Executive dashboard data' })
  getExecutiveDashboard(@CurrentTenant() tenantId: string) {
    return this.dashboardService.getExecutiveDashboard(tenantId);
  }

  @Get('operator')
  @ApiOperation({
    summary: 'Operator / daily-driver dashboard',
    description:
      'Returns tasks assigned to the current user, pending evidence, controls due for testing, and audit deadlines',
  })
  @ApiOkResponse({ description: 'Operator dashboard data' })
  getOperatorDashboard(
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.dashboardService.getOperatorDashboard(tenantId, user.id);
  }
}
