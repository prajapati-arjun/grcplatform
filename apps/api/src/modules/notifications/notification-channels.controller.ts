import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Logger,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiOkResponse,
  ApiCreatedResponse,
  ApiBearerAuth,
  ApiParam,
  ApiNoContentResponse,
} from '@nestjs/swagger';
import { PrismaService } from '../../database/prisma.service';
import { CurrentUser, CurrentUserPayload } from '../../common/decorators/current-user.decorator';
import { CurrentTenant } from '../../common/decorators/current-tenant.decorator';
import { ParseUuidPipe } from '../../common/pipes/parse-uuid.pipe';
import { CreateChannelDto } from './dto/create-channel.dto';
import { UpdateChannelDto } from './dto/update-channel.dto';
import { NotificationChannelService } from './channels/notification-channel.service';
import { NotificationType } from './templates/notification-templates';

@ApiTags('notification-channels')
@ApiBearerAuth('access-token')
@Controller({ path: ['notification-channels', 'notifications/channels'], version: '1' })
export class NotificationChannelsController {
  private readonly logger = new Logger(NotificationChannelsController.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly channelService: NotificationChannelService,
  ) {}

  @Post()
  @ApiOperation({ summary: 'Create a notification channel configuration' })
  @ApiCreatedResponse({ description: 'Channel created successfully' })
  async create(
    @Body() dto: CreateChannelDto,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    this.logger.log(`Creating ${dto.channelType} channel for tenant ${tenantId}`);

    return (this.prisma as any).notificationChannel.create({
      data: {
        tenant_id: tenantId,
        channel_type: dto.channelType,
        name: dto.name,
        config: dto.config ?? {},
        is_active: dto.isEnabled ?? true,
        created_by: user.id,
      },
    });
  }

  @Get()
  @ApiOperation({ summary: 'List notification channels for the current tenant' })
  @ApiOkResponse({ description: 'List of notification channels' })
  async findAll(@CurrentTenant() tenantId: string) {
    return (this.prisma as any).notificationChannel.findMany({
      where: { tenant_id: tenantId },
      orderBy: { created_at: 'desc' },
    });
  }

  @Put(':id')
  @ApiOperation({ summary: 'Update a notification channel configuration' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiOkResponse({ description: 'Channel updated successfully' })
  async update(
    @Param('id', ParseUuidPipe) id: string,
    @Body() dto: UpdateChannelDto,
    @CurrentTenant() tenantId: string,
  ) {
    const existing = await (this.prisma as any).notificationChannel.findFirst({
      where: { id, tenant_id: tenantId },
    });

    if (!existing) {
      throw new NotFoundException('Notification channel not found');
    }

    return (this.prisma as any).notificationChannel.update({
      where: { id },
      data: {
        ...(dto.channelType && { channel_type: dto.channelType }),
        ...(dto.name && { name: dto.name }),
        ...(dto.config !== undefined && { config: dto.config }),
        ...(dto.isEnabled !== undefined && { is_active: dto.isEnabled }),
      },
    });
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a notification channel configuration' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiNoContentResponse({ description: 'Channel deleted successfully' })
  async remove(
    @Param('id', ParseUuidPipe) id: string,
    @CurrentTenant() tenantId: string,
  ) {
    const existing = await (this.prisma as any).notificationChannel.findFirst({
      where: { id, tenant_id: tenantId },
    });

    if (!existing) {
      throw new NotFoundException('Notification channel not found');
    }

    await (this.prisma as any).notificationChannel.delete({ where: { id } });
  }

  @Post(':id/test')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Send a test notification through a channel' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiOkResponse({ description: 'Test notification result' })
  async test(
    @Param('id', ParseUuidPipe) id: string,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    const channel = await (this.prisma as any).notificationChannel.findFirst({
      where: { id, tenant_id: tenantId },
    });

    if (!channel) {
      throw new NotFoundException('Notification channel not found');
    }

    const testNotification = {
      title: 'Test Notification',
      message: 'This is a test notification from Secureline GRC to verify your channel configuration.',
      type: NotificationType.SYSTEM,
      actionUrl: undefined,
      metadata: { test: true },
      createdAt: new Date(),
    };

    const results = await this.channelService.send(
      testNotification,
      [channel.channel_type],
      tenantId,
      user.email,
    );

    const result = results[0];

    return {
      channelId: id,
      channelType: channel.channel_type,
      success: result?.success ?? false,
      error: result?.error ?? null,
    };
  }
}
