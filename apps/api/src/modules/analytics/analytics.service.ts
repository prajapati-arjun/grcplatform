import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';

@Injectable()
export class AnalyticsService {
  constructor(private readonly prisma: PrismaService) {}

  async getAnalytics(tenantId: string) {
    const rows = await this.prisma.$queryRaw<
      Array<{
        controls: number;
        risks: number;
        findings: number;
        evidence: number;
        audits: number;
        frameworks: number;
      }>
    >`
      SELECT
        (SELECT COUNT(*)::int FROM controls c WHERE c.tenant_id = ${tenantId}::uuid AND c.deleted_at IS NULL) AS controls,
        (SELECT COUNT(*)::int FROM risks r WHERE r.tenant_id = ${tenantId}::uuid) AS risks,
        (SELECT COUNT(*)::int FROM findings f WHERE f.tenant_id = ${tenantId}::uuid) AS findings,
        (SELECT COUNT(*)::int FROM evidence_items e WHERE e.tenant_id = ${tenantId}::uuid) AS evidence,
        (SELECT COUNT(*)::int FROM audits a WHERE a.tenant_id = ${tenantId}::uuid) AS audits,
        (SELECT COUNT(*)::int FROM frameworks fw WHERE fw.tenant_id = ${tenantId}::uuid) AS frameworks
    `;
    const summary = rows[0] ?? {
      controls: 0,
      risks: 0,
      findings: 0,
      evidence: 0,
      audits: 0,
      frameworks: 0,
    };

    return {
      summary,
      complianceTrend: [],
    };
  }
}
