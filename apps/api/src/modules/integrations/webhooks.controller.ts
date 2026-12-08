import {
  Controller,
  Post,
  Body,
  Headers,
  Param,
  HttpCode,
  HttpStatus,
  Logger,
  UnauthorizedException,
  NotFoundException,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiOkResponse } from '@nestjs/swagger';
import * as crypto from 'crypto';
import { PrismaService } from '../../database/prisma.service';
import { IntegrationProvider } from './dto/create-integration.dto';

// ─────────────────────────────────────────────────────────────────────────────
// Webhook payload shapes — narrow + tolerant. We log and skip on bad payloads
// rather than 500 (these come from external systems we don't control).
// ─────────────────────────────────────────────────────────────────────────────

interface SonarQubeIssue {
  key: string;
  rule: string;
  severity?: 'INFO' | 'MINOR' | 'MAJOR' | 'CRITICAL' | 'BLOCKER';
  type?: 'BUG' | 'VULNERABILITY' | 'CODE_SMELL' | 'SECURITY_HOTSPOT';
  message?: string;
  component?: string;
  line?: number;
  status?: string;
}

interface SonarQubeWebhookPayload {
  serverUrl?: string;
  taskId?: string;
  status?: 'IN_PROGRESS' | 'SUCCESS' | 'FAILED' | 'CANCELED';
  analysedAt?: string;
  project?: { key?: string; name?: string; url?: string };
  qualityGate?: { name?: string; status?: 'OK' | 'WARN' | 'ERROR'; conditions?: unknown[] };
  issues?: SonarQubeIssue[]; // older Sonar webhooks include issues; modern ones require API pull
}

interface JenkinsTrivyVuln {
  VulnerabilityID: string;
  PkgName?: string;
  Severity?: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL' | 'UNKNOWN';
  Title?: string;
  Description?: string;
  PrimaryURL?: string;
}

interface JenkinsWebhookPayload {
  jobName: string;
  buildNumber: number;
  buildUrl?: string;
  buildStatus?: 'SUCCESS' | 'FAILURE' | 'UNSTABLE' | 'ABORTED';
  gitCommit?: string;
  gitBranch?: string;
  trivyResults?: { Results?: { Vulnerabilities?: JenkinsTrivyVuln[] }[] }[];
  gitleaksFindings?: Array<{
    RuleID: string;
    Description?: string;
    File?: string;
    StartLine?: number;
    Match?: string;
  }>;
  sonarQualityGate?: 'OK' | 'WARN' | 'ERROR';
}

// ─────────────────────────────────────────────────────────────────────────────
// Severity mapping — to FindingSeverity enum
// ─────────────────────────────────────────────────────────────────────────────

const SONAR_SEV: Record<string, 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW' | 'INFORMATIONAL'> = {
  BLOCKER: 'CRITICAL',
  CRITICAL: 'HIGH',
  MAJOR: 'MEDIUM',
  MINOR: 'LOW',
  INFO: 'INFORMATIONAL',
};
const TRIVY_SEV: Record<string, 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW' | 'INFORMATIONAL'> = {
  CRITICAL: 'CRITICAL',
  HIGH: 'HIGH',
  MEDIUM: 'MEDIUM',
  LOW: 'LOW',
  UNKNOWN: 'INFORMATIONAL',
};

// ─────────────────────────────────────────────────────────────────────────────
// Controller
// ─────────────────────────────────────────────────────────────────────────────

@ApiTags('Integration Webhooks')
@Controller({ path: 'integrations/webhooks', version: '1' })
export class IntegrationWebhooksController {
  private readonly logger = new Logger(IntegrationWebhooksController.name);

  constructor(private readonly prisma: PrismaService) {}

  // ───────────────────────────────────────────────────────
  // POST /api/v1/integrations/webhooks/sonarqube/:integrationId
  // Header: X-Sonar-Webhook-HMAC-SHA256 (if Sonar webhook secret configured)
  // ───────────────────────────────────────────────────────

  @Post('sonarqube/:integrationId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Ingest a SonarQube webhook (Quality Gate + new issues)' })
  @ApiOkResponse({ description: 'Findings ingested' })
  async sonarqube(
    @Param('integrationId') integrationId: string,
    @Headers('x-sonar-webhook-hmac-sha256') signature: string | undefined,
    @Body() payload: SonarQubeWebhookPayload,
  ): Promise<void> {
    const integration = await this.loadIntegration(integrationId, IntegrationProvider.SONARQUBE);
    this.verifyHmac(integration.config, signature, JSON.stringify(payload));

    const projectKey = payload.project?.key ?? 'unknown';
    const issues = payload.issues ?? [];

    if (issues.length === 0) {
      this.logger.log(
        `Sonar webhook received (gate=${payload.qualityGate?.status ?? 'n/a'}, project=${projectKey}, no issues in payload — pull-mode supported via /api/issues/search)`,
      );
    }

    let written = 0;
    for (const issue of issues) {
      const sev = SONAR_SEV[issue.severity ?? 'INFO'] ?? 'INFORMATIONAL';
      const dedupeKey = `${integration.id}:${issue.key}`;
      await this.prisma.connectorFinding.upsert({
        where: {
          tenantId_integrationId_externalId: {
            tenantId: integration.tenantId,
            integrationId: integration.id,
            externalId: issue.key,
          },
        },
        create: {
          tenantId: integration.tenantId,
          integrationId: integration.id,
          externalId: issue.key,
          title: (issue.message ?? issue.rule).slice(0, 500),
          description: issue.message,
          severity: sev,
          source: 'SONARQUBE',
          category: issue.type ?? 'CODE_SMELL',
          resourceId: issue.component,
          recommendation: `Open in Sonar: ${payload.serverUrl ?? ''}/issues?id=${encodeURIComponent(issue.key)}`,
          rawData: issue as object,
          status: issue.status === 'CLOSED' ? 'RESOLVED' : 'ACTIVE',
          firstSeenAt: new Date(),
          lastSeenAt: new Date(),
          dedupeKey,
        },
        update: {
          severity: sev,
          status: issue.status === 'CLOSED' ? 'RESOLVED' : 'ACTIVE',
          lastSeenAt: new Date(),
          rawData: issue as object,
        },
      });
      written++;
    }

    await this.prisma.integration.update({
      where: { id: integration.id },
      data: { lastSyncAt: new Date(), lastSyncStatus: 'COMPLETED', lastSyncError: null },
    });

    this.logger.log(`Sonar webhook ingested: ${written} findings, gate=${payload.qualityGate?.status}`);
  }

  // ───────────────────────────────────────────────────────
  // POST /api/v1/integrations/webhooks/jenkins/:integrationId
  // Body: combined post-build payload (Trivy + Gitleaks + Sonar gate)
  // Header: X-GRC-Webhook-Secret (shared secret in integration.config.webhookSecret)
  // ───────────────────────────────────────────────────────

  @Post('jenkins/:integrationId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Ingest a Jenkins post-build webhook (Trivy + Gitleaks + Sonar)' })
  @ApiOkResponse({ description: 'Findings ingested' })
  async jenkins(
    @Param('integrationId') integrationId: string,
    @Headers('x-grc-webhook-secret') secret: string | undefined,
    @Body() payload: JenkinsWebhookPayload,
  ): Promise<void> {
    const integration = await this.loadIntegration(integrationId, IntegrationProvider.JENKINS);
    this.verifySharedSecret(integration.config, secret);

    let written = 0;

    // Trivy CVEs
    const vulns = (payload.trivyResults ?? [])
      .flatMap((r) => r.Results ?? [])
      .flatMap((r) => r.Vulnerabilities ?? []);
    for (const v of vulns) {
      const sev = TRIVY_SEV[v.Severity ?? 'UNKNOWN'] ?? 'INFORMATIONAL';
      const externalId = `${payload.jobName}#${payload.buildNumber}:${v.VulnerabilityID}:${v.PkgName ?? ''}`;
      await this.prisma.connectorFinding.upsert({
        where: {
          tenantId_integrationId_externalId: {
            tenantId: integration.tenantId,
            integrationId: integration.id,
            externalId,
          },
        },
        create: {
          tenantId: integration.tenantId,
          integrationId: integration.id,
          externalId,
          title: `${v.VulnerabilityID} in ${v.PkgName ?? '(pkg)'}`.slice(0, 500),
          description: v.Description ?? v.Title,
          severity: sev,
          source: 'TRIVY_CI',
          category: 'DEPENDENCY_VULN',
          resourceId: v.PkgName,
          recommendation: v.PrimaryURL,
          rawData: v as object,
          firstSeenAt: new Date(),
          lastSeenAt: new Date(),
          dedupeKey: `${integration.id}:${v.VulnerabilityID}:${v.PkgName ?? ''}`,
        },
        update: { lastSeenAt: new Date(), severity: sev, rawData: v as object },
      });
      written++;
    }

    // Gitleaks secrets
    for (const leak of payload.gitleaksFindings ?? []) {
      const externalId = `${payload.jobName}#${payload.buildNumber}:${leak.RuleID}:${leak.File}:${leak.StartLine}`;
      await this.prisma.connectorFinding.upsert({
        where: {
          tenantId_integrationId_externalId: {
            tenantId: integration.tenantId,
            integrationId: integration.id,
            externalId,
          },
        },
        create: {
          tenantId: integration.tenantId,
          integrationId: integration.id,
          externalId,
          title: `Secret leaked: ${leak.RuleID}`.slice(0, 500),
          description: leak.Description ?? `Detected in ${leak.File}:${leak.StartLine}`,
          severity: 'CRITICAL',
          source: 'GITLEAKS_CI',
          category: 'SECRET_LEAK',
          resourceId: `${leak.File}:${leak.StartLine}`,
          recommendation: 'Rotate the leaked credential immediately; remove from git history (git-filter-repo).',
          rawData: leak as object,
          firstSeenAt: new Date(),
          lastSeenAt: new Date(),
          dedupeKey: `${integration.id}:${leak.RuleID}:${leak.File}:${leak.StartLine}`,
        },
        update: { lastSeenAt: new Date() },
      });
      written++;
    }

    await this.prisma.integration.update({
      where: { id: integration.id },
      data: { lastSyncAt: new Date(), lastSyncStatus: 'COMPLETED', lastSyncError: null },
    });

    this.logger.log(
      `Jenkins webhook ingested: job=${payload.jobName}#${payload.buildNumber} status=${payload.buildStatus} findings=${written}`,
    );
  }

  // ───────────────────────────────────────────────────────
  // Helpers
  // ───────────────────────────────────────────────────────

  private async loadIntegration(id: string, expectedProvider: IntegrationProvider) {
    const integration = await this.prisma.integration.findUnique({ where: { id } });
    if (!integration || integration.deletedAt) throw new NotFoundException('Integration not found');
    if (integration.provider !== expectedProvider) {
      throw new NotFoundException(`Integration is not a ${expectedProvider} integration`);
    }
    return integration;
  }

  private verifyHmac(config: unknown, signature: string | undefined, body: string): void {
    const secret = (config as { webhookSecret?: string } | null)?.webhookSecret;
    if (!secret) return; // unsigned — accept (config-controlled)
    if (!signature) throw new UnauthorizedException('Missing webhook signature');
    const expected = crypto.createHmac('sha256', secret).update(body).digest('hex');
    if (!crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(signature))) {
      throw new UnauthorizedException('Invalid webhook signature');
    }
  }

  private verifySharedSecret(config: unknown, presented: string | undefined): void {
    const secret = (config as { webhookSecret?: string } | null)?.webhookSecret;
    if (!secret) return;
    if (!presented || presented !== secret) {
      throw new UnauthorizedException('Invalid webhook secret');
    }
  }
}
