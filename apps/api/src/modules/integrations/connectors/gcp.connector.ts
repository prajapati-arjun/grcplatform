import { Injectable, Logger } from '@nestjs/common';
import { GoogleAuth, JWT } from 'google-auth-library';
import { compute_v1, google } from 'googleapis';
import { PrismaService } from '../../../database/prisma.service';
import { CredentialVaultService } from '../../../common/services/credential-vault.service';
import { SyncResult } from './aws.connector';

// ─────────────────────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────────────────────

interface GcpCredentials {
  projectId: string;
  serviceAccountKey: Record<string, unknown>; // JSON key file content
}

type GcpCredentialObject = { type: 'service_account' } & GcpCredentials;

interface GcpClientBundle {
  auth: GoogleAuth;
  projectId: string;
  compute: compute_v1.Compute;
}

// ─────────────────────────────────────────────────────────────────────────────
// Evidence constants
// ─────────────────────────────────────────────────────────────────────────────

const EVIDENCE_SOURCE = 'AUTOMATED';

// ─────────────────────────────────────────────────────────────────────────────
// Service
// ─────────────────────────────────────────────────────────────────────────────

@Injectable()
export class GcpConnectorService {
  private readonly logger = new Logger(GcpConnectorService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly vault: CredentialVaultService,
  ) {}

  // ────────────────────────────────────────────────────────
  // Public API
  // ────────────────────────────────────────────────────────

  /**
   * Test GCP connectivity by listing Compute Engine zones.
   */
  async testConnection(
    credential: GcpCredentialObject,
    config: Record<string, unknown>,
  ): Promise<{ success: boolean; projectId?: string; error?: string }> {
    try {
      const clients = this.getGcpClients(credential);

      // Verify connectivity by listing zones
      await clients.compute.zones.list({ project: clients.projectId });

      this.logger.log(
        `GCP connection test successful. ProjectId=${clients.projectId}`,
      );

      return {
        success: true,
        projectId: clients.projectId,
      };
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(`GCP connection test failed: ${message}`);
      return { success: false, error: message };
    }
  }

  /**
   * Collect evidence from Cloud Audit Logs, SCC findings snapshot,
   * and Organization policy compliance.
   */
  async collectEvidence(
    credential: GcpCredentialObject,
    config: Record<string, unknown>,
    integrationId: string,
    tenantId: string,
  ): Promise<SyncResult> {
    const result: SyncResult = { discovered: 0, synced: 0, failed: 0, errors: [] };

    let clients: GcpClientBundle;
    try {
      clients = this.getGcpClients(credential);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      result.errors.push(`Failed to initialise GCP clients: ${msg}`);
      result.failed++;
      return result;
    }

    // ── Cloud Audit Logs snapshot ────────────────────────────────────────
    try {
      const logging = google.logging({ version: 'v2', auth: clients.auth });
      const now = new Date();
      const oneDayAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000);

      const logFilter = [
        `resource.type="project"`,
        `logName="projects/${clients.projectId}/logs/cloudaudit.googleapis.com%2Factivity"`,
        `timestamp>="${oneDayAgo.toISOString()}"`,
        `timestamp<="${now.toISOString()}"`,
      ].join(' AND ');

      const response = await logging.entries.list({
        requestBody: {
          resourceNames: [`projects/${clients.projectId}`],
          filter: logFilter,
          pageSize: 500,
          orderBy: 'timestamp desc',
        },
      });

      const entries = response.data.entries ?? [];
      result.discovered += entries.length;

      if (entries.length > 0) {
        const snapshot = {
          source: 'GCP_CLOUD_AUDIT_LOG',
          collectedAt: now.toISOString(),
          projectId: clients.projectId,
          entryCount: entries.length,
          entries: entries.map((e: any) => ({
            timestamp: e.timestamp,
            severity: e.severity,
            logName: e.logName,
            resourceType: e.resource?.type,
            methodName: e.protoPayload?.methodName,
            callerIp: e.protoPayload?.requestMetadata?.callerIp,
            principalEmail: e.protoPayload?.authenticationInfo?.principalEmail,
          })),
        };

        await (this.prisma as any).evidenceItem.create({
          data: {
            tenantId,
            integrationId,
            title: `GCP Cloud Audit Log Snapshot (${clients.projectId})`,
            description: `Automated collection of ${entries.length} audit log entries from the last 24 hours`,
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
      result.errors.push(`GCP Cloud Audit Log evidence collection failed: ${msg}`);
    }

    // ── Organization Policy compliance snapshot ──────────────────────────
    try {
      const orgPolicy = google.orgpolicy({ version: 'v2', auth: clients.auth });

      const constraintsResponse = await orgPolicy.projects.constraints.list({
        parent: `projects/${clients.projectId}`,
      });

      const constraints = constraintsResponse.data.constraints ?? [];
      result.discovered += constraints.length;

      if (constraints.length > 0) {
        const policies: Record<string, unknown>[] = [];

        for (const constraint of constraints) {
          try {
            const policyResponse = await orgPolicy.projects.policies.get({
              name: `projects/${clients.projectId}/policies/${constraint.name?.split('/').pop()}`,
            });
            policies.push({
              constraint: constraint.name,
              displayName: constraint.displayName,
              description: constraint.description,
              policy: policyResponse.data,
            });
          } catch {
            // Policy may not be set for this constraint — skip
            policies.push({
              constraint: constraint.name,
              displayName: constraint.displayName,
              description: constraint.description,
              policy: null,
            });
          }
        }

        const snapshot = {
          source: 'GCP_ORG_POLICY',
          collectedAt: new Date().toISOString(),
          projectId: clients.projectId,
          constraintCount: constraints.length,
          policies,
        };

        await (this.prisma as any).evidenceItem.create({
          data: {
            tenantId,
            integrationId,
            title: `GCP Organization Policy Snapshot (${clients.projectId})`,
            description: `Automated collection of ${constraints.length} organization policy constraints`,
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
      result.errors.push(`GCP Organization Policy evidence collection failed: ${msg}`);
    }

    this.logger.log(
      `[${integrationId}] GCP evidence collection complete. ` +
        `discovered=${result.discovered} synced=${result.synced} failed=${result.failed}`,
    );

    return result;
  }

  // ────────────────────────────────────────────────────────
  // Private helpers — client factory
  // ────────────────────────────────────────────────────────

  private getGcpClients(credential: GcpCredentialObject): GcpClientBundle {
    const serviceAccountKey = credential.serviceAccountKey as Record<string, string>;
    const projectId = credential.projectId;

    const auth = new GoogleAuth({
      credentials: {
        client_email: serviceAccountKey.client_email,
        private_key: serviceAccountKey.private_key,
        project_id: projectId,
      },
      scopes: [
        'https://www.googleapis.com/auth/cloud-platform',
        'https://www.googleapis.com/auth/compute.readonly',
        'https://www.googleapis.com/auth/devstorage.read_only',
        'https://www.googleapis.com/auth/sqlservice.admin',
        'https://www.googleapis.com/auth/logging.read',
      ],
    });

    const compute = google.compute({ version: 'v1', auth });

    return {
      auth,
      projectId,
      compute,
    };
  }
}
