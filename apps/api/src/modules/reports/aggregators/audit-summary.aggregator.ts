import { Injectable } from '@nestjs/common';
import { ReportParametersDto } from '../dto/create-report.dto';
import { AuditAggregator } from './audit-aggregator';

@Injectable()
export class AuditSummaryAggregator {
  constructor(private readonly auditAggregator: AuditAggregator) {}

  async aggregate(
    tenantId: string,
    parameters?: ReportParametersDto,
  ): Promise<Record<string, unknown>> {
    const base = await this.auditAggregator.aggregate(tenantId, parameters);

    const audits = base.audits ?? [];
    const completedAudits = audits.filter((a) => a.status === 'COMPLETED').length;
    const inProgressAudits = audits.filter((a) =>
      ['IN_PROGRESS', 'FIELDWORK', 'REVIEW'].includes(a.status),
    ).length;
    const openFindings =
      base.totalFindings - (base.findingsByStatus?.CLOSED ?? 0) - (base.findingsByStatus?.RESOLVED ?? 0);

    return {
      ...base,
      coverPage: {
        title: 'Audit Summary Report',
        generatedAt: base.generatedAt,
      },
      executiveSummary: {
        kpis: {
          totalAudits: base.totalAudits,
          completedAudits,
          inProgressAudits,
          totalFindings: base.totalFindings,
          openFindings,
        },
      },
      detailSections: {
        audits: base.audits,
        findingsBySeverity: base.findingsBySeverity,
        findingsByStatus: base.findingsByStatus,
        capaStatus: base.capaStatus,
        timeline: base.timeline,
      },
      appendix: {
        methodology:
          'Audit figures are computed from tenant-scoped audits, findings, and CAPA records for the selected period.',
        rawCounts: {
          auditsByStatus: base.auditsByStatus,
          findingsBySeverity: base.findingsBySeverity,
          findingsByStatus: base.findingsByStatus,
        },
      },
    };
  }
}
