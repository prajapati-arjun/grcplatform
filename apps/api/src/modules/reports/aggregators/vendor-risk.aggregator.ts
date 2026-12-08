import { Injectable } from '@nestjs/common';
import { ReportParametersDto } from '../dto/create-report.dto';
import { VendorAggregator } from './vendor-aggregator';

@Injectable()
export class VendorRiskAggregator {
  constructor(private readonly vendorAggregator: VendorAggregator) {}

  async aggregate(
    tenantId: string,
    parameters?: ReportParametersDto,
  ): Promise<Record<string, unknown>> {
    const base = await this.vendorAggregator.aggregate(tenantId, parameters);

    const highRiskVendors = (base.vendors ?? []).filter(
      (v) => typeof v.riskScore === 'number' && v.riskScore >= 75,
    ).length;
    const expiringContracts = base.contractStatusSummary?.expiringSoon ?? 0;

    return {
      ...base,
      coverPage: {
        title: 'Vendor Risk Report',
        generatedAt: base.generatedAt,
      },
      executiveSummary: {
        kpis: {
          totalVendors: base.totalVendors,
          averageRiskScore: base.averageRiskScore,
          highRiskVendors,
          expiringContracts,
          questionnaireCompletionRate: base.questionnaireCompletionRate,
        },
      },
      detailSections: {
        vendorsByTier: base.vendorsByTier,
        vendorsByStatus: base.vendorsByStatus,
        vendors: base.vendors,
        contractStatusSummary: base.contractStatusSummary,
      },
      appendix: {
        methodology:
          'Vendor risk metrics are based on latest available assessment, contract, and questionnaire records per vendor.',
      },
    };
  }
}
