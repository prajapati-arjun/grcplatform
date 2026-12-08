import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import { ReportParametersDto } from '../dto/create-report.dto';
import { ComplianceAggregator } from './compliance-aggregator';
import { RiskAggregator } from './risk-aggregator';
import { AuditAggregator } from './audit-aggregator';
import { EvidenceAggregator } from './evidence-aggregator';
import { VendorAggregator } from './vendor-aggregator';

export interface ExecutiveDashboardData {
  generatedAt: string;
  kpis: ExecutiveKPIs;
  complianceSummary: {
    overallPercent: number;
    frameworks: { name: string; shortName: string; percent: number }[];
  };
  riskSummary: {
    totalRisks: number;
    byLevel: Record<string, number>;
    averageResidualScore: number;
    topRisks: { id: string; title: string; score: number; level: string }[];
  };
  auditSummary: {
    totalAudits: number;
    openFindings: number;
    findingsBySeverity: Record<string, number>;
    overdueCapas: number;
  };
  evidenceSummary: {
    coveragePercent: number;
    expiringCount: number;
    staleCount: number;
  };
  vendorSummary: {
    totalVendors: number;
    averageRiskScore: number;
    expiringContracts: number;
  };
  trends: ExecutiveTrends;
}

interface ExecutiveKPIs {
  overallCompliancePercent: number;
  totalOpenRisks: number;
  totalOpenFindings: number;
  evidenceCoveragePercent: number;
  vendorCount: number;
  overdueItems: number;
}

interface ExecutiveTrends {
  direction: 'IMPROVING' | 'STABLE' | 'DECLINING';
  notes: string[];
}

@Injectable()
export class ExecutiveAggregator {
  private readonly logger = new Logger(ExecutiveAggregator.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly complianceAggregator: ComplianceAggregator,
    private readonly riskAggregator: RiskAggregator,
    private readonly auditAggregator: AuditAggregator,
    private readonly evidenceAggregator: EvidenceAggregator,
    private readonly vendorAggregator: VendorAggregator,
  ) {}

  async aggregate(
    tenantId: string,
    parameters?: ReportParametersDto,
  ): Promise<ExecutiveDashboardData> {
    this.logger.log(`Aggregating executive dashboard data for tenant ${tenantId}`);

    const [compliance, risk, audit, evidence, vendor] =
      await Promise.all([
        this.complianceAggregator.aggregate(tenantId, parameters),
        this.riskAggregator.aggregate(tenantId, parameters),
        this.auditAggregator.aggregate(tenantId, parameters),
        this.evidenceAggregator.aggregate(tenantId, parameters),
        this.vendorAggregator.aggregate(tenantId, parameters),
      ]);

    // Derive top risks (top 5 by inherent score)
    const topRisks = risk.risks
      .slice(0, 5)
      .map((r) => ({
        id: r.id,
        title: r.title,
        score: r.inherentScore,
        level: r.riskLevel,
      }));

    // Open risks = total minus closed/accepted
    const closedRisks =
      (risk.risksByStatus['CLOSED'] ?? 0) +
      (risk.risksByStatus['ACCEPTED'] ?? 0);
    const openRisks = risk.totalRisks - closedRisks;

    // Open findings
    const closedFindings =
      (audit.findingsByStatus['CLOSED'] ?? 0) +
      (audit.findingsByStatus['REMEDIATED'] ?? 0);
    const openFindings = audit.totalFindings - closedFindings;

    // Trend analysis (simplified heuristic)
    const trendNotes: string[] = [];
    let score = 0;

    if (compliance.overallCompliancePercent >= 80) {
      score++;
      trendNotes.push('Compliance posture is strong');
    } else if (compliance.overallCompliancePercent < 50) {
      score--;
      trendNotes.push('Compliance posture needs attention');
    }

    if (openFindings <= 5) {
      score++;
      trendNotes.push('Open findings count is low');
    } else if (openFindings > 20) {
      score--;
      trendNotes.push(`${openFindings} open findings require attention`);
    }

    if (evidence.overallCoveragePercent >= 80) {
      score++;
      trendNotes.push('Evidence coverage is strong');
    } else if (evidence.overallCoveragePercent < 50) {
      score--;
      trendNotes.push('Evidence coverage gaps identified');
    }

    if (audit.capaStatus.overdue > 0) {
      score--;
      trendNotes.push(`${audit.capaStatus.overdue} overdue CAPA actions`);
    }

    const direction: ExecutiveTrends['direction'] =
      score > 0 ? 'IMPROVING' : score < 0 ? 'DECLINING' : 'STABLE';

    return {
      generatedAt: new Date().toISOString(),
      kpis: {
        overallCompliancePercent: compliance.overallCompliancePercent,
        totalOpenRisks: openRisks,
        totalOpenFindings: openFindings,
        evidenceCoveragePercent: evidence.overallCoveragePercent,
        vendorCount: vendor.totalVendors,
        overdueItems: audit.capaStatus.overdue,
      },
      complianceSummary: {
        overallPercent: compliance.overallCompliancePercent,
        frameworks: compliance.frameworks.map((f) => ({
          name: f.frameworkName,
          shortName: f.shortName,
          percent: f.compliancePercent,
        })),
      },
      riskSummary: {
        totalRisks: risk.totalRisks,
        byLevel: risk.risksByLevel,
        averageResidualScore: risk.averageResidualScore,
        topRisks,
      },
      auditSummary: {
        totalAudits: audit.totalAudits,
        openFindings,
        findingsBySeverity: audit.findingsBySeverity,
        overdueCapas: audit.capaStatus.overdue,
      },
      evidenceSummary: {
        coveragePercent: evidence.overallCoveragePercent,
        expiringCount: evidence.expiringEvidence.length,
        staleCount:
          evidence.freshnessBreakdown.find((b) => b.label.startsWith('Stale'))
            ?.count ?? 0,
      },
      vendorSummary: {
        totalVendors: vendor.totalVendors,
        averageRiskScore: vendor.averageRiskScore,
        expiringContracts: vendor.contractStatusSummary.expiringSoon,
      },
      trends: {
        direction,
        notes: trendNotes,
      },
    };
  }
}
