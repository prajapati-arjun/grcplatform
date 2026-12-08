import { Injectable, NotFoundException } from '@nestjs/common';
import * as crypto from 'crypto';
import { PrismaService } from '../../database/prisma.service';

export interface ApiKeyRecord {
  id: string;
  name: string;
  prefix: string;
  hash: string;
  scopes: string[];
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
}

type TenantSettingsShape = Record<string, unknown> & {
  api_keys?: ApiKeyRecord[];
};

@Injectable()
export class ApiKeysService {
  constructor(private readonly prisma: PrismaService) {}

  private async getSettings(tenantId: string): Promise<TenantSettingsShape> {
    const tenant = await this.prisma.tenant.findUniqueOrThrow({
      where: { id: tenantId },
      select: { settings: true },
    });
    return (tenant.settings as TenantSettingsShape) ?? {};
  }

  private async saveSettings(tenantId: string, settings: TenantSettingsShape) {
    await this.prisma.tenant.update({
      where: { id: tenantId },
      data: { settings: settings as object },
    });
  }

  async listKeys(tenantId: string) {
    const settings = await this.getSettings(tenantId);
    const keys: ApiKeyRecord[] = settings.api_keys ?? [];
    return keys
      .filter((k) => !k.revokedAt)
      .map(({ hash: _hash, ...rest }) => rest);
  }

  async createKey(tenantId: string, name: string, scopes: string[]) {
    const settings = await this.getSettings(tenantId);
    const existing: ApiKeyRecord[] = settings.api_keys ?? [];

    const rawKey = `grc_${crypto.randomBytes(24).toString('hex')}`;
    const prefix = rawKey.slice(0, 12);
    const hash = crypto.createHash('sha256').update(rawKey).digest('hex');
    const id = crypto.randomUUID();

    const record: ApiKeyRecord = {
      id,
      name,
      prefix,
      hash,
      scopes,
      createdAt: new Date().toISOString(),
      lastUsedAt: null,
      revokedAt: null,
    };

    await this.saveSettings(tenantId, {
      ...settings,
      api_keys: [...existing, record],
    });

    // Return the full key only once
    return { id, name, prefix, scopes, createdAt: record.createdAt, key: rawKey };
  }

  async revokeKey(tenantId: string, keyId: string) {
    const settings = await this.getSettings(tenantId);
    const keys: ApiKeyRecord[] = settings.api_keys ?? [];
    const idx = keys.findIndex((k) => k.id === keyId && !k.revokedAt);
    if (idx === -1) throw new NotFoundException('API key not found');
    keys[idx] = { ...keys[idx], revokedAt: new Date().toISOString() };
    await this.saveSettings(tenantId, { ...settings, api_keys: keys });
    return { revoked: true };
  }
}
