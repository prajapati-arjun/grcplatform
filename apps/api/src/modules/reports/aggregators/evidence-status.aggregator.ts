import { Injectable } from '@nestjs/common';
import { ReportParametersDto } from '../dto/create-report.dto';
import { EvidenceAggregator } from './evidence-aggregator';

@Injectable()
export class EvidenceStatusAggregator {
  constructor(private readonly evidenceAggregator: EvidenceAggregator) {}

  async aggregate(
    tenantId: string,
    parameters?: ReportParametersDto,
  ): Promise<Record<string, unknown>> {
    const base = await this.evidenceAggregator.aggregate(tenantId, parameters);

    const freshnessTrend = (base.freshnessBreakdown ?? []).map((bucket) => ({
      label: bucket.label,
      value: bucket.percent,
    }));
    const expiringSoon = (base.expiringEvidence ?? []).filter((e) => e.daysUntilExpiry <= 30).length;

    return {
      ...base,
      coverPage: {
        title: 'Evidence Status Report',
        generatedAt: base.generatedAt,
      },
      executiveSummary: {
        kpis: {
          totalEvidence: base.totalEvidence,
          overallCoveragePercent: base.overallCoveragePercent,
          expiringSoon,
          controlsCovered: (base.coverageByControl ?? []).filter((c) => c.hasCurrentEvidence).length,
        },
        trendLines: {
          freshnessTrend,
        },
      },
      detailSections: {
        evidenceByStatus: base.evidenceByStatus,
        freshnessBreakdown: base.freshnessBreakdown,
        expiringEvidence: base.expiringEvidence,
        coverageByControl: base.coverageByControl,
      },
      appendix: {
        methodology:
          'Evidence freshness and coverage are calculated from active evidence items and control links in the tenant.',
      },
    };
  }
}
