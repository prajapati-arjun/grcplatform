import { Injectable, NotFoundException, Logger, Inject, forwardRef } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { PaginationQueryDto, PaginatedResponseDto } from '../../common/dto/pagination.dto';
import { NotificationsGateway } from './notifications.gateway';
import { NotificationChannelService, ChannelDeliveryResult } from './channels/notification-channel.service';
import { ChannelType } from './dto/create-channel.dto';
import { UserPreferencesService } from './user-preferences.service';

/**
 * Minimal structural shape of a Prisma transaction client that exposes
 * the `notification.create` call. We intentionally do NOT import
 * `Prisma.TransactionClient` here because the rest of this service
 * uses `(this.prisma as any)` casts, and a strict transaction-client
 * type would clash with that pattern. Callers (the workflow runner)
 * pass a real Prisma transaction client via `prismaTenantClient`; the
 * structural type simply documents what we actually use.
 */
export interface TransactionClientNotificationOnly {
  notification: {
    create(args: { data: Record<string, unknown> }): Promise<unknown>;
  };
}

export interface CreateNotificationDto {
  userId: string;
  tenantId: string;
  title: string;
  message: string;
  type?: string;
  entityType?: string;
  entityId?: string;
  actionUrl?: string;
  metadata?: Record<string, unknown>;
  /** Event catalogue key for user preferences, e.g. finding.created.high */
  eventKey?: string;
  /** Optional list of channels to deliver through (defaults to IN_APP only) */
  channels?: ChannelType[];
  /** Recipient email for EMAIL channel */
  recipientEmail?: string;
}

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(forwardRef(() => NotificationsGateway))
    private readonly gateway: NotificationsGateway,
    private readonly channelService: NotificationChannelService,
    private readonly userPreferencesService: UserPreferencesService,
  ) {}

  async findAll(userId: string, tenantId: string, query: PaginationQueryDto): Promise<PaginatedResponseDto<any>> {
    const { skip, limit = 20 } = query;

    const where = { user_id: userId, tenant_id: tenantId };

    const [data, total] = await Promise.all([
      (this.prisma as any).notification.findMany({
        where,
        skip,
        take: limit,
        orderBy: { created_at: 'desc' },
      }),
      (this.prisma as any).notification.count({ where }),
    ]);

    return PaginatedResponseDto.of(data, total, query);
  }

  async markAsRead(id: string, userId: string): Promise<any> {
    const notification = await (this.prisma as any).notification.findFirst({
      where: { id, user_id: userId },
    });

    if (!notification) throw new NotFoundException('Notification not found');

    const updated = await (this.prisma as any).notification.update({
      where: { id },
      data: { is_read: true, read_at: new Date() },
    });

    // Push real-time read event
    this.gateway.notifyRead(userId, id);

    // Push updated unread count
    const count = await this.getUnreadCount(userId, notification.tenant_id);
    this.gateway.broadcastUnreadCount(userId, count);

    return updated;
  }

  async markAllAsRead(userId: string, tenantId: string): Promise<{ count: number }> {
    const result = await (this.prisma as any).notification.updateMany({
      where: { user_id: userId, tenant_id: tenantId, is_read: false },
      data: { is_read: true, read_at: new Date() },
    });

    // Push updated unread count (zero after mark-all)
    this.gateway.broadcastUnreadCount(userId, 0);

    return { count: result.count };
  }

  async create(dto: CreateNotificationDto): Promise<any> {
    // 1. Persist the in-app notification. Schema fields are
    //    snake_case; there's no `action_url` or `metadata` column on
    //    Notification so we fold action-url into body (temporarily)
    //    and drop metadata at the persistence layer. It still flows
    //    through to the external-channel delivery below.
    const notification = await (this.prisma as any).notification.create({
      data: {
        user_id: dto.userId,
        tenant_id: dto.tenantId,
        title: dto.title,
        body: dto.message,
        type: dto.type ?? 'SYSTEM',
        entity_type: dto.entityType ?? null,
        entity_id: dto.entityId ?? null,
        is_read: false,
      },
    });

    // 2. Push real-time WebSocket notification
    this.gateway.sendToUser(dto.userId, notification);

    // 3. Push updated unread count
    const unreadCount = await this.getUnreadCount(dto.userId, dto.tenantId);
    this.gateway.broadcastUnreadCount(dto.userId, unreadCount);

    // 4. Deliver to additional channels (non-blocking), honoring per-user preferences
    let externalChannels: ChannelType[] = [];
    if (dto.channels && dto.channels.length > 0) {
      externalChannels = dto.channels.filter((c) => c !== ChannelType.IN_APP);
    } else {
      const resolved = await this.userPreferencesService.resolveChannelsForEvent(
        dto.userId,
        dto.tenantId,
        dto.eventKey,
      );
      externalChannels = this.userPreferencesService.mapToExternalChannels(resolved);
    }
    if (externalChannels.length > 0) {
      const recipientEmail = dto.recipientEmail ?? (await this.resolveUserEmail(dto.userId));
      this.deliverToExternalChannels({ ...dto, recipientEmail }, externalChannels).catch((error) => {
        this.logger.error(
          `External channel delivery failed: ${(error as Error).message}`,
          (error as Error).stack,
        );
      });
    }

    return notification;
  }

  /**
   * Tenant-bound variant of {@link create} for callers that already
   * own a Prisma transaction client with `set_current_tenant()` set on
   * the connection (e.g. the workflow runner). The Notification row
   * MUST be inserted through that client so PostgreSQL FORCE RLS sees
   * the right tenant context — otherwise the insert is unguarded.
   *
   * Real-time gateway and external-channel delivery are intentionally
   * skipped here: those side effects are unrelated to the DB write
   * being RLS-bound, and queueing them inside the transaction would
   * either fan out before commit (lost rollbacks) or block the worker.
   * The workflow runner gets the durable in-app row; the websocket
   * push will pick the row up on the user's next poll.
   *
   * Uses a structural type for `tx` rather than `Prisma.TransactionClient`
   * to avoid coupling to the rest of the service's `(prisma as any)`
   * casts, which conflict with strict transaction-client typing.
   */
  async createWithClient(
    tx: TransactionClientNotificationOnly,
    dto: CreateNotificationDto,
  ): Promise<any> {
    return tx.notification.create({
      data: {
        user_id: dto.userId,
        tenant_id: dto.tenantId,
        title: dto.title,
        body: dto.message,
        type: dto.type ?? 'SYSTEM',
        entity_type: dto.entityType ?? null,
        entity_id: dto.entityId ?? null,
        is_read: false,
      },
    });
  }

  async getUnreadCount(userId: string, tenantId: string): Promise<number> {
    return (this.prisma as any).notification.count({
      where: { user_id: userId, tenant_id: tenantId, is_read: false },
    });
  }

  /**
   * Send a notification to all users in a tenant (e.g., for system-wide announcements).
   */
  async broadcastToTenant(
    tenantId: string,
    title: string,
    message: string,
    type?: string,
    metadata?: Record<string, unknown>,
  ): Promise<void> {
    this.gateway.sendToTenant(tenantId, { title, message, type: type ?? 'SYSTEM', metadata });
  }

  // ─── Private Helpers ──────────────────────────────────────────────────

  private async deliverToExternalChannels(
    dto: CreateNotificationDto,
    channels: ChannelType[],
  ): Promise<ChannelDeliveryResult[]> {
    return this.channelService.send(
      {
        title: dto.title,
        message: dto.message,
        type: dto.type,
        entityType: dto.entityType,
        entityId: dto.entityId,
        actionUrl: dto.actionUrl,
        metadata: dto.metadata,
      },
      channels,
      dto.tenantId,
      dto.recipientEmail,
    );
  }

  private async resolveUserEmail(userId: string): Promise<string | undefined> {
    const user = await (this.prisma as any).user.findUnique({
      where: { id: userId },
      select: { email: true },
    });
    return user?.email ?? undefined;
  }
}
