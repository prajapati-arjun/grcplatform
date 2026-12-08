import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';

type TenantSettingsShape = {
  timezone?: string;
  date_format?: string;
  data_retention_days?: number;
};

@Injectable()
export class SettingsService {
  constructor(private readonly prisma: PrismaService) {}

  async getSettings(tenantId: string) {
    const tenant = await this.prisma.tenant.findUniqueOrThrow({
      where: { id: tenantId },
      select: { id: true, name: true, settings: true, status: true },
    });
    const settings = (tenant.settings as TenantSettingsShape | null) ?? {};
    return {
      workspaceName: tenant.name,
      timezone: settings.timezone ?? 'UTC',
      dateFormat: settings.date_format ?? 'MMM D, YYYY',
      dataRetentionDays: settings.data_retention_days ?? 365,
      plan: String(tenant.status).toLowerCase() === 'active' ? 'enterprise' : 'standard',
    };
  }

  async updateSettings(
    tenantId: string,
    dto: {
      workspaceName?: string;
      timezone?: string;
      dateFormat?: string;
      dataRetentionDays?: number;
    },
  ) {
    const existing = await this.prisma.tenant.findUniqueOrThrow({
      where: { id: tenantId },
      select: { settings: true },
    });
    const current = (existing.settings as TenantSettingsShape | null) ?? {};
    const merged: TenantSettingsShape = {
      ...current,
      ...(dto.timezone ? { timezone: dto.timezone } : {}),
      ...(dto.dateFormat ? { date_format: dto.dateFormat } : {}),
      ...(dto.dataRetentionDays !== undefined
        ? { data_retention_days: dto.dataRetentionDays }
        : {}),
    };
    await this.prisma.tenant.update({
      where: { id: tenantId },
      data: {
        ...(dto.workspaceName ? { name: dto.workspaceName } : {}),
        settings: merged,
      },
    });
    return this.getSettings(tenantId);
  }

  async getIntegrationSettings(tenantId: string) {
    const [integrations, channels] = await Promise.all([
      this.prisma.integration.findMany({
        where: { tenantId },
        select: { id: true, name: true, provider: true, status: true, lastSyncAt: true },
      }),
      (this.prisma as any).notificationChannel.findMany({
        where: { tenantId },
        select: { id: true, name: true, channelType: true, isEnabled: true },
      }),
    ]);
    return { integrations, notificationChannels: channels };
  }
}
