import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import { SyncResult } from './aws.connector';

// ─────────────────────────────────────────────────────────────────────────────
// Dynamic import for oracledb — avoids compile-time issues on machines that
// do not have Oracle Instant Client installed (e.g., CI without Oracle libs).
// ─────────────────────────────────────────────────────────────────────────────
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let oracledb: any;

async function getOracleDb(): Promise<typeof import('oracledb')> {
  if (!oracledb) {
    oracledb = await import('oracledb');
    // Use thin mode by default (no Instant Client required for basic TCP connections).
    // Switch to thick mode via initOracleClient() for Wallet / mTLS support.
    oracledb.initOracleClient?.(); // no-op in thin mode
  }
  return oracledb;
}

// ─────────────────────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────────────────────

type OracleCredential =
  | {
      type: 'basic';
      host: string;
      port: number;
      serviceName: string;
      username: string;
      password: string;
      useTls?: boolean;
    }
  | {
      type: 'wallet';
      username: string;
      password: string;
      walletPath: string;
      serviceName?: string;
      useTls?: boolean;
    };

// ─────────────────────────────────────────────────────────────────────────────
// Service
// ─────────────────────────────────────────────────────────────────────────────

@Injectable()
export class OracleDbConnectorService {
  private readonly logger = new Logger(OracleDbConnectorService.name);

  constructor(private readonly prisma: PrismaService) {}

  // ────────────────────────────────────────────────────────
  // Public API
  // ────────────────────────────────────────────────────────

  /**
   * Test Oracle DB connectivity.
   * Executes a lightweight `SELECT 1 FROM DUAL` query and returns DB version.
   */
  async testConnection(
    credential: OracleCredential,
    _config: Record<string, unknown>,
  ): Promise<{ success: boolean; serverVersion?: string; error?: string }> {
    let connection: import('oracledb').Connection | undefined;
    try {
      const ora = await getOracleDb();
      connection = await ora.getConnection(this.buildConnectionConfig(credential));

      const result = await connection.execute<[string]>(
        `SELECT version FROM v$instance`,
        [],
        { outFormat: ora.OUT_FORMAT_ARRAY },
      );

      const version = result.rows?.[0]?.[0] ?? 'unknown';
      this.logger.log(`Oracle DB connection test successful. Version=${version}`);
      return { success: true, serverVersion: version };
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : String(error);
      this.logger.warn(`Oracle DB connection test failed: ${msg}`);
      return { success: false, error: msg };
    } finally {
      if (connection) await connection.close().catch(() => undefined);
    }
  }

  /**
   * Collect Oracle audit log entries from UNIFIED_AUDIT_TRAIL (or DBA_AUDIT_TRAIL
   * as fallback) since the given cutoff date.
   */
  async collectAuditLogs(
    credential: OracleCredential,
    config: Record<string, unknown>,
    integrationId: string,
    tenantId: string,
    since?: Date,
  ): Promise<SyncResult> {
    const result: SyncResult = { discovered: 0, synced: 0, failed: 0, errors: [] };
    let connection: import('oracledb').Connection | undefined;

    const cutoff = since ?? new Date(Date.now() - 24 * 60 * 60 * 1000); // last 24h default

    try {
      const ora = await getOracleDb();
      connection = await ora.getConnection(this.buildConnectionConfig(credential));

      // Try UNIFIED_AUDIT_TRAIL first (12c+), fall back to DBA_AUDIT_TRAIL
      let auditRows: Array<Record<string, unknown>> = [];

      try {
        const unifiedResult = await connection.execute(
          `SELECT dbusername, action_name, object_name, object_type,
                  event_timestamp, return_code, unified_audit_policies,
                  client_identifier, os_username
             FROM unified_audit_trail
            WHERE event_timestamp > :since
            ORDER BY event_timestamp DESC
            FETCH FIRST 5000 ROWS ONLY`,
          { since: cutoff },
          { outFormat: ora.OUT_FORMAT_OBJECT },
        );
        auditRows = (unifiedResult.rows ?? []) as Array<Record<string, unknown>>;
      } catch {
        // Fallback to legacy DBA_AUDIT_TRAIL
        const legacyResult = await connection.execute(
          `SELECT username, action_name, obj_name, obj_type,
                  timestamp, returncode, client_id, os_username
             FROM dba_audit_trail
            WHERE timestamp > :since
            ORDER BY timestamp DESC
            FETCH FIRST 5000 ROWS ONLY`,
          { since: cutoff },
          { outFormat: ora.OUT_FORMAT_OBJECT },
        );
        auditRows = (legacyResult.rows ?? []) as Array<Record<string, unknown>>;
      }

      result.discovered = auditRows.length;

      if (auditRows.length > 0) {
        // Store as a batch evidence item (rather than individual rows)
        await (this.prisma as any).evidenceItem.create({
          data: {
            tenantId,
            integrationId,
            title: `Oracle DB Audit Log Batch (${auditRows.length} events)`,
            description: `Automated collection of ${auditRows.length} audit events from ${cutoff.toISOString()} to ${new Date().toISOString()}`,
            sourceType: 'AUTOMATED',
            collectedAt: new Date(),
            rawData: {
              source: 'ORACLE_AUDIT_TRAIL',
              cutoff: cutoff.toISOString(),
              rowCount: auditRows.length,
              // Limit stored rows to first 1000 to keep payload manageable
              sampleRows: auditRows.slice(0, 1000),
            } as unknown as Record<string, unknown>,
          },
        });

        result.synced++;
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      result.failed++;
      result.errors.push(`Oracle DB audit log collection failed: ${msg}`);
    } finally {
      if (connection) await connection.close().catch(() => undefined);
    }

    this.logger.log(
      `[${integrationId}] Oracle audit log collection complete. ` +
        `events=${result.discovered} synced=${result.synced} failed=${result.failed}`,
    );

    return result;
  }

  // ────────────────────────────────────────────────────────
  // Private helpers
  // ────────────────────────────────────────────────────────

  private buildConnectionConfig(credential: OracleCredential): {
    user: string;
    password: string;
    connectString: string;
    walletLocation?: string;
    walletPassword?: string;
  } {
    if (credential.type === 'basic') {
      const connectString = `${credential.host}:${credential.port}/${credential.serviceName}`;
      return {
        user: credential.username,
        password: credential.password,
        connectString,
      };
    }

    // Wallet-based connection (Oracle Wallet / mTLS)
    return {
      user: credential.username,
      password: credential.password,
      connectString: credential.serviceName ?? `(DESCRIPTION=(ADDRESS=(PROTOCOL=TCPS)(HOST=)(PORT=2484))(CONNECT_DATA=(SERVICE_NAME=${credential.serviceName ?? 'orclpdb1'})))`,
      walletLocation: credential.walletPath,
    };
  }
}
