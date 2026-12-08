import { Injectable, Logger } from '@nestjs/common';
import {
  STSClient,
  AssumeRoleCommand,
  GetCallerIdentityCommand,
  AssumeRoleCommandInput,
} from '@aws-sdk/client-sts';
import {
  ConfigServiceClient,
  DescribeConfigRulesCommand,
} from '@aws-sdk/client-config-service';
import { PrismaService } from '../../../database/prisma.service';
import { CredentialVaultService } from '../../../common/services/credential-vault.service';

// ─────────────────────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────────────────────

export interface SyncResult {
  discovered: number;
  synced: number;
  failed: number;
  errors: string[];
}

interface AwsClientBundle {
  configService: ConfigServiceClient;
  region: string;
  accountId: string;
}

type AwsCredentialObject =
  | { type: 'assume_role'; roleArn: string; externalId?: string }
  | { type: 'access_key'; accessKeyId: string; secretAccessKey: string; sessionToken?: string };

// ─────────────────────────────────────────────────────────────────────────────
// Evidence constants
// ─────────────────────────────────────────────────────────────────────────────

const EVIDENCE_SOURCE = 'AUTOMATED';

// ─────────────────────────────────────────────────────────────────────────────
// Service
// ─────────────────────────────────────────────────────────────────────────────

@Injectable()
export class AwsConnectorService {
  private readonly logger = new Logger(AwsConnectorService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly vault: CredentialVaultService,
  ) {}

  // ────────────────────────────────────────────────────────
  // Public API
  // ────────────────────────────────────────────────────────

  /**
   * Test AWS connectivity by calling STS GetCallerIdentity.
   * Handles both assume_role and access_key credential types.
   */
  async testConnection(
    credential: AwsCredentialObject,
    config: Record<string, unknown>,
  ): Promise<{ success: boolean; accountId?: string; error?: string }> {
    try {
      const region = (config.region as string) ?? 'us-east-1';
      const baseCredentials = await this.resolveBaseCredentials(credential, region);

      const stsClient = new STSClient({ region, credentials: baseCredentials });
      const identity = await stsClient.send(new GetCallerIdentityCommand({}));

      this.logger.log(
        `AWS connection test successful. AccountId=${identity.Account}, ARN=${identity.Arn}`,
      );

      return {
        success: true,
        accountId: identity.Account,
      };
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(`AWS connection test failed: ${message}`);
      return { success: false, error: message };
    }
  }

  /**
   * Collect evidence from AWS Config snapshots and CloudTrail trail status.
   * Creates EvidenceItem records with sourceType = 'AUTOMATED'.
   */
  async collectEvidence(
    credential: AwsCredentialObject,
    config: Record<string, unknown>,
    integrationId: string,
    tenantId: string,
  ): Promise<SyncResult> {
    const result: SyncResult = { discovered: 0, synced: 0, failed: 0, errors: [] };

    let clients: AwsClientBundle;
    try {
      clients = await this.getAwsClients(credential, config);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      result.errors.push(`Failed to initialise AWS clients: ${msg}`);
      result.failed++;
      return result;
    }

    // ── AWS Config compliance snapshot ──────────────────────────────────────
    try {
      const configResp = await clients.configService.send(
        new DescribeConfigRulesCommand({}),
      );
      const rules = configResp.ConfigRules ?? [];
      result.discovered += rules.length;

      if (rules.length > 0) {
        const snapshot = {
          source: 'AWS_CONFIG',
          collectedAt: new Date().toISOString(),
          region: clients.region,
          accountId: clients.accountId,
          ruleCount: rules.length,
          rules: rules.map((r) => ({
            name: r.ConfigRuleName,
            arn: r.ConfigRuleArn,
            state: r.ConfigRuleState,
          })),
        };

        await (this.prisma as any).evidenceItem.create({
          data: {
            tenantId,
            integrationId,
            title: `AWS Config Rules Snapshot (${clients.region})`,
            description: `Automated collection of ${rules.length} AWS Config rules from account ${clients.accountId}`,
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
      result.errors.push(`AWS Config evidence collection failed: ${msg}`);
    }

    this.logger.log(
      `[${integrationId}] Evidence collection complete. ` +
        `discovered=${result.discovered} synced=${result.synced} failed=${result.failed}`,
    );

    return result;
  }

  // ────────────────────────────────────────────────────────
  // Private helpers — client factory
  // ────────────────────────────────────────────────────────

  /**
   * Resolves AWS credentials from either assume_role or access_key type,
   * then instantiates the AWS Config SDK client used by collectEvidence.
   */
  private async getAwsClients(
    credential: AwsCredentialObject,
    config: Record<string, unknown>,
  ): Promise<AwsClientBundle> {
    const region = (config.region as string) ?? 'us-east-1';
    const resolvedCredentials = await this.resolveBaseCredentials(credential, region);

    const clientConfig = { region, credentials: resolvedCredentials };

    const stsClient = new STSClient(clientConfig);
    const identity = await stsClient.send(new GetCallerIdentityCommand({}));
    const accountId = identity.Account ?? 'unknown';

    return {
      configService: new ConfigServiceClient(clientConfig),
      region,
      accountId,
    };
  }

  /**
   * Resolves AWS credential provider from the stored credential type.
   * For assume_role: calls STS AssumeRole and returns temporary credentials.
   * For access_key: returns static credentials directly.
   */
  private async resolveBaseCredentials(
    credential: AwsCredentialObject,
    region: string,
  ): Promise<{
    accessKeyId: string;
    secretAccessKey: string;
    sessionToken?: string;
  }> {
    if (credential.type === 'assume_role') {
      const stsClient = new STSClient({ region });

      const input: AssumeRoleCommandInput = {
        RoleArn: credential.roleArn,
        RoleSessionName: `secureline-grc-${Date.now()}`,
        DurationSeconds: 3600,
      };

      if (credential.externalId) {
        input.ExternalId = credential.externalId;
      }

      const response = await stsClient.send(new AssumeRoleCommand(input));

      if (!response.Credentials) {
        throw new Error(`STS AssumeRole did not return credentials for role ${credential.roleArn}`);
      }

      return {
        accessKeyId: response.Credentials.AccessKeyId!,
        secretAccessKey: response.Credentials.SecretAccessKey!,
        sessionToken: response.Credentials.SessionToken,
      };
    }

    // access_key flow — static credentials
    return {
      accessKeyId: credential.accessKeyId,
      secretAccessKey: credential.secretAccessKey,
      sessionToken: credential.sessionToken,
    };
  }
}

