import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../database/prisma.service';
import { ReportParametersDto } from '../dto/create-report.dto';

export interface RiskRegisterData {
  generatedAt: string;
  totalRisks: number;
  risksByStatus: Record<string, number>;
  risksByLevel: Record<string, number>;
  averageInherentScore: number;
  averageResidualScore: number;
  heatmapData: HeatmapCell[];
  risks: RiskItem[];
}

interface HeatmapCell {
  likelihood: number;
  impact: number;
  count: number;
  riskIds: string[];
}

interface RiskItem {
  id: string;
  code: string;
  title: string;
  description: string;
  status: string;
  category: string;
  inherentLikelihood: number;
  inherentImpact: number;
  inherentScore: number;
  residualLikelihood: number;
  residualImpact: number;
  residualScore: number;
  riskLevel: string;
  treatmentPlan: string | null;
  treatmentStatus: string | null;
  ownerId: string | null;
  ownerName: string | null;
  mappedControls: { id: string; code: string; title: string; status: string }[];
  createdAt: string;
  updatedAt: string;
}

@Injectable()
export class RiskAggregator {
  private readonly logger = new Logger(RiskAggregator.name);

  constructor(private readonly prisma: PrismaService) {}

  async aggregate(
    tenantId: string,
    parameters?: ReportParametersDto,
  ): Promise<RiskRegisterData> {
    this.logger.log(`Aggregating risk register data for tenant ${tenantId}`);

    const where: Prisma.RiskWhereInput = {
      tenant_id: tenantId,
      deleted_at: null,
    };

    if (parameters?.riskIds?.length) {
      where.id = { in: parameters.riskIds };
    }
    const createdAtFilter: Prisma.DateTimeFilter = {};
    if (parameters?.startDate) createdAtFilter.gte = new Date(parameters.startDate);
    if (parameters?.endDate) createdAtFilter.lte = new Date(parameters.endDate);
    if (Object.keys(createdAtFilter).length > 0) where.created_at = createdAtFilter;

    const risks = await this.prisma.risk.findMany({
      where,
      include: {
        owner: { select: { id: true, first_name: true, last_name: true } },
        risk_control_links: {
          include: {
            control: {
              select: { id: true, code: true, title: true, status: true },
            },
          },
        },
      },
      orderBy: { inherent_score: 'desc' },
    });

    const risksByStatus: Record<string, number> = {};
    const risksByLevel: Record<string, number> = {};
    const heatmapMap = new Map<string, HeatmapCell>();
    let totalInherent = 0;
    let totalResidual = 0;

    const toNum = (d: Prisma.Decimal | number | null | undefined): number =>
      d === null || d === undefined ? 0 : Number(d);

    const riskItems: RiskItem[] = risks.map((r: any) => {
      risksByStatus[r.status] = (risksByStatus[r.status] ?? 0) + 1;

      const residualScore = toNum(r.residual_score);
      const inherentScore = toNum(r.inherent_score);
      const level = this.calculateRiskLevel(residualScore || inherentScore);
      risksByLevel[level] = (risksByLevel[level] ?? 0) + 1;

      const likelihood = r.residual_likelihood ?? r.inherent_likelihood ?? 0;
      const impact = r.residual_impact ?? r.inherent_impact ?? 0;
      const cellKey = `${likelihood}-${impact}`;
      if (!heatmapMap.has(cellKey)) {
        heatmapMap.set(cellKey, { likelihood, impact, count: 0, riskIds: [] });
      }
      const cell = heatmapMap.get(cellKey)!;
      cell.count++;
      cell.riskIds.push(r.id);

      totalInherent += inherentScore;
      totalResidual += residualScore;

      const ownerName = r.owner
        ? `${r.owner.first_name ?? ''} ${r.owner.last_name ?? ''}`.trim()
        : null;

      return {
        id: r.id,
        code: r.code ?? '',
        title: r.title,
        description: r.description ?? '',
        status: r.status,
        category: r.category ?? 'UNCATEGORIZED',
        inherentLikelihood: r.inherent_likelihood ?? 0,
        inherentImpact: r.inherent_impact ?? 0,
        inherentScore,
        residualLikelihood: r.residual_likelihood ?? 0,
        residualImpact: r.residual_impact ?? 0,
        residualScore,
        riskLevel: level,
        treatmentPlan: r.treatment_plan ?? null,
        treatmentStatus: r.treatment_status ?? null,
        ownerId: r.owner_user_id ?? null,
        ownerName,
        mappedControls: (r.risk_control_links ?? [])
          .map((m: any) => m.control)
          .filter((c: any) => c !== null)
          .map((c: any) => ({
            id: c.id,
            code: c.code,
            title: c.title,
            status: c.status,
          })),
        createdAt: r.created_at?.toISOString() ?? '',
        updatedAt: r.updated_at?.toISOString() ?? '',
      };
    });

    const totalRisks = risks.length;

    return {
      generatedAt: new Date().toISOString(),
      totalRisks,
      risksByStatus,
      risksByLevel,
      averageInherentScore:
        totalRisks > 0 ? Math.round((totalInherent / totalRisks) * 100) / 100 : 0,
      averageResidualScore:
        totalRisks > 0 ? Math.round((totalResidual / totalRisks) * 100) / 100 : 0,
      heatmapData: Array.from(heatmapMap.values()),
      risks: riskItems,
    };
  }

  private calculateRiskLevel(score: number): string {
    if (score >= 20) return 'CRITICAL';
    if (score >= 15) return 'HIGH';
    if (score >= 10) return 'MEDIUM';
    if (score >= 5) return 'LOW';
    return 'VERY_LOW';
  }
}
