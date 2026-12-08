import { Injectable, Logger } from '@nestjs/common';
import { ClientSecretCredential } from '@azure/identity';
import { NetworkManagementClient } from '@azure/arm-network';
import { SecurityCenter } from '@azure/arm-security';
import { MonitorClient } from '@azure/arm-monitor';
import { PrismaService } from '../../../database/prisma.service';
import { CredentialVaultService } from '../../../common/services/credential-vault.service';
import { SyncResult } from './aws.connector';

// ─────────────────────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────────────────────

interface AzureCredentials {
  tenantId: string;
  clientId: string;
  clientSecret: string;
  subscriptionId: string;
}

type AzureCredentialObject = { type: 'service_principal' } & AzureCredentials;

interface AzureClientBundle {
  credential: ClientSecretCredential;
  security: SecurityCenter;
  monitor: MonitorClient;
  subscriptionId: string;
  azureTenantId: string;
}

// ─────────────────────────────────────────────────────────────────────────────
// Evidence constants
// ─────────────────────────────────────────────────────────────────────────────

const EVIDENCE_SOURCE = 'AUTOMATED';

// ─────────────────────────────────────────────────────────────────────────────
// Service
// ─────────────────────────────────────────────────────────────────────────────

@Injectable()
export class AzureConnectorService {
  private readonly logger = new Logger(AzureConnectorService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly vault: CredentialVaultService,
  ) {}

  // ────────────────────────────────────────────────────────
  // Public API
  // ────────────────────────────────────────────────────────

  /**
   * Test Azure connectivity by listing resource groups.
   */
  async testConnection(
    credential: AzureCredentialObject,
    config: Record<string, unknown>,
  ): Promise<{ success: boolean; subscriptionId?: string; error?: string }> {
    try {
      const azureCred = new ClientSecretCredential(
        credential.tenantId,
        credential.clientId,
        credential.clientSecret,
      );

      const subscriptionId = credential.subscriptionId;

      const networkClient = new NetworkManagementClient(azureCred, subscriptionId);
      const iterator = networkClient.virtualNetworks.listAll();
      await iterator.next();

      this.logger.log(
        `Azure connection test successful. SubscriptionId=${subscriptionId}, TenantId=${credential.tenantId}`,
      );

      return {
        success: true,
        subscriptionId,
      };
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(`Azure connection test failed: ${message}`);
      return { success: false, error: message };
    }
  }

  /**
   * Collect evidence from Azure Activity Logs, Policy compliance state,
   * and Defender assessment results.
   */
  async collectEvidence(
    credential: AzureCredentialObject,
    config: Record<string, unknown>,
    integrationId: string,
    tenantId: string,
  ): Promise<SyncResult> {
    const result: SyncResult = { discovered: 0, synced: 0, failed: 0, errors: [] };

    let clients: AzureClientBundle;
    try {
      clients = this.getAzureClients(credential);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      result.errors.push(`Failed to initialise Azure clients: ${msg}`);
      result.failed++;
      return result;
    }

    // ── Activity Log snapshot ────────────────────────────────────────────
    try {
      const now = new Date();
      const oneDayAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000);
      const filter = `eventTimestamp ge '${oneDayAgo.toISOString()}' and eventTimestamp le '${now.toISOString()}'`;

      const logsIterator = clients.monitor.activityLogs.list(filter);
      const logEntries: Record<string, unknown>[] = [];

      for await (const entry of logsIterator) {
        logEntries.push({
          operationName: entry.operationName?.localizedValue ?? entry.operationName?.value,
          status: entry.status?.localizedValue ?? entry.status?.value,
          caller: entry.caller,
          eventTimestamp: entry.eventTimestamp,
          resourceId: entry.resourceId,
          category: entry.category?.localizedValue ?? entry.category?.value,
        });

        // Cap at 500 entries per evidence snapshot
        if (logEntries.length >= 500) break;
      }

      result.discovered += logEntries.length;

      if (logEntries.length > 0) {
        const snapshot = {
          source: 'AZURE_ACTIVITY_LOG',
          collectedAt: now.toISOString(),
          subscriptionId: clients.subscriptionId,
          tenantId: clients.azureTenantId,
          entryCount: logEntries.length,
          entries: logEntries,
        };

        await (this.prisma as any).evidenceItem.create({
          data: {
            tenantId,
            integrationId,
            title: `Azure Activity Log Snapshot (${clients.subscriptionId})`,
            description: `Automated collection of ${logEntries.length} activity log entries from the last 24 hours`,
            sourceType: EVIDENCE_SOURCE,
            collectedAt: now,
            rawData: snapshot as unknown as Record<string, unknown>,
          },
        });

        result.synced++;
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      result.failed++;
      result.errors.push(`Azure Activity Log evidence collection failed: ${msg}`);
    }

    // ── Secure Score snapshot ────────────────────────────────────────────
    try {
      const secureScores: Record<string, unknown>[] = [];
      const scoresIterator = clients.security.secureScores.list();

      for await (const score of scoresIterator) {
        const sc = score as unknown as {
          displayName?: string;
          weight?: number;
          score?: { current?: number; max?: number; percentage?: number };
        };
        secureScores.push({
          displayName: sc.displayName,
          currentScore: sc.score?.current,
          maxScore: sc.score?.max,
          percentage: sc.score?.percentage,
          weight: sc.weight,
        });
      }

      result.discovered += secureScores.length;

      if (secureScores.length > 0) {
        const snapshot = {
          source: 'AZURE_SECURE_SCORE',
          collectedAt: new Date().toISOString(),
          subscriptionId: clients.subscriptionId,
          scores: secureScores,
        };

        await (this.prisma as any).evidenceItem.create({
          data: {
            tenantId,
            integrationId,
            title: `Azure Secure Score Snapshot (${clients.subscriptionId})`,
            description: `Automated collection of ${secureScores.length} secure score entries`,
            sourceType: EVIDENCE_SOURCE,
            collectedAt: new Date(),
            rawData: snapshot as unknown as Record<string, unknown>,
          },
        });

        result.synced++;
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      result.failed++;
      result.errors.push(`Azure Secure Score evidence collection failed: ${msg}`);
    }

    this.logger.log(
      `[${integrationId}] Azure evidence collection complete. ` +
        `discovered=${result.discovered} synced=${result.synced} failed=${result.failed}`,
    );

    return result;
  }

  // ────────────────────────────────────────────────────────
  // Private helpers — client factory
  // ────────────────────────────────────────────────────────

  private getAzureClients(credential: AzureCredentialObject): AzureClientBundle {
    const azureCred = new ClientSecretCredential(
      credential.tenantId,
      credential.clientId,
      credential.clientSecret,
    );

    const subscriptionId = credential.subscriptionId;

    return {
      credential: azureCred,
      security: new SecurityCenter(azureCred, subscriptionId),
      monitor: new MonitorClient(azureCred, subscriptionId),
      subscriptionId,
      azureTenantId: credential.tenantId,
    };
  }
}
