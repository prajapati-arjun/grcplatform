import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import {
  NotificationPreferenceChannel,
  NOTIFICATION_PREFERENCE_CHANNELS,
  NotificationPreferenceItemDto,
} from './dto/update-preferences.dto';
import { ChannelType } from './dto/create-channel.dto';

const EVENT_CATALOGUE = [
  'finding.created.critical',
  'finding.created.high',
  'finding.created.medium',
  'finding.assigned',
  'evidence.expiring',
  'audit.assigned',
  'capa.overdue',
  'system.announcement',
] as const;

@Injectable()
export class UserPreferencesService {
  constructor(private readonly prisma: PrismaService) {}

  async getEventCatalogue(tenantId: string) {
    const tenantChannels = await this.getTenantChannelAvailability(tenantId);
    return EVENT_CATALOGUE.map((eventKey) => ({
      eventKey,
      defaultChannels: this.applyTenantChannelAvailability(
        this.defaultChannelsForEvent(eventKey),
        tenantChannels,
      ),
    }));
  }

  async getPreferences(userId: string, tenantId: string) {
    const [rows, tenantChannels] = await Promise.all([
      (this.prisma as any).userNotificationPreference.findMany({
        where: { userId, tenantId },
      }),
      this.getTenantChannelAvailability(tenantId),
    ]);

    const byEvent = new Map<string, any>();
    for (const row of rows) {
      byEvent.set(row.eventKey, row);
    }

    return EVENT_CATALOGUE.map((eventKey) => {
      const existing = byEvent.get(eventKey);
      const fallbackChannels = this.applyTenantChannelAvailability(
        this.defaultChannelsForEvent(eventKey),
        tenantChannels,
      );
      return {
        eventKey,
        channels: existing?.channels ?? fallbackChannels,
        isEnabled: existing?.isEnabled ?? true,
      };
    });
  }

  async replacePreferences(userId: string, tenantId: string, items: NotificationPreferenceItemDto[]) {
    const invalid = items.filter((item) => !EVENT_CATALOGUE.includes(item.eventKey as any));
    if (invalid.length > 0) {
      throw new BadRequestException(
        `Unsupported event keys: ${invalid.map((i) => i.eventKey).join(', ')}`,
      );
    }

    await (this.prisma as any).$transaction([
      (this.prisma as any).userNotificationPreference.deleteMany({
        where: { tenantId, userId },
      }),
      (this.prisma as any).userNotificationPreference.createMany({
        data: items.map((item) => ({
          tenantId,
          userId,
          eventKey: item.eventKey,
          channels: item.channels,
          isEnabled: item.isEnabled,
        })),
      }),
    ]);

    return this.getPreferences(userId, tenantId);
  }

  async resolveChannelsForEvent(
    userId: string,
    tenantId: string,
    eventKey?: string,
  ): Promise<NotificationPreferenceChannel[]> {
    if (!eventKey || !EVENT_CATALOGUE.includes(eventKey as any)) {
      return ['in_app'];
    }

    const [existing, tenantChannels] = await Promise.all([
      (this.prisma as any).userNotificationPreference.findUnique({
        where: {
          tenantId_userId_eventKey: { tenantId, userId, eventKey },
        },
      }),
      this.getTenantChannelAvailability(tenantId),
    ]);

    if (existing?.isEnabled === false) {
      return ['in_app'];
    }

    const channels = (existing?.channels as NotificationPreferenceChannel[] | undefined)
      ?? this.defaultChannelsForEvent(eventKey);
    return this.applyTenantChannelAvailability(channels, tenantChannels);
  }

  mapToExternalChannels(channels: NotificationPreferenceChannel[]): ChannelType[] {
    const mapped: ChannelType[] = [];
    for (const channel of channels) {
      if (channel === 'email') mapped.push(ChannelType.EMAIL);
      if (channel === 'slack') mapped.push(ChannelType.SLACK);
    }
    return Array.from(new Set(mapped));
  }

  private defaultChannelsForEvent(eventKey: string): NotificationPreferenceChannel[] {
    if (eventKey.endsWith('.critical') || eventKey.endsWith('.high')) {
      return ['in_app', 'email'];
    }
    return ['in_app'];
  }

  private async getTenantChannelAvailability(tenantId: string) {
    const rows = await (this.prisma as any).notificationChannel.findMany({
      where: { tenant_id: tenantId, is_active: true, deleted_at: null },
      select: { channel_type: true },
    });
    const enabled = new Set<string>(rows.map((r: any) => String(r.channel_type).toLowerCase()));
    return {
      email: enabled.has('email'),
      slack: enabled.has('slack'),
    };
  }

  private applyTenantChannelAvailability(
    channels: NotificationPreferenceChannel[],
    tenant: { email: boolean; slack: boolean },
  ): NotificationPreferenceChannel[] {
    return channels.filter((channel) => {
      if (channel === 'email') return tenant.email;
      if (channel === 'slack') return tenant.slack;
      return true;
    });
  }
}
