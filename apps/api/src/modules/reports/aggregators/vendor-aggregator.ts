import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../database/prisma.service';
import { ReportParametersDto } from '../dto/create-report.dto';

export interface VendorRiskData {
  generatedAt: string;
  totalVendors: number;
  vendorsByTier: Record<string, number>;
  vendorsByStatus: Record<string, number>;
  averageRiskScore: number;
  vendors: VendorItem[];
  contractStatusSummary: ContractStatusSummary;
  questionnaireCompletionRate: number;
}

interface VendorItem {
  id: string;
  name: string;
  tier: string;
  status: string;
  riskScore: number | null;
  lastAssessmentDate: string | null;
  contractStatus: string | null;
  contractExpiryDate: string | null;
  questionnaireStatus: string | null;
  category: string | null;
  primaryContactEmail: string | null;
}

interface ContractStatusSummary {
  active: number;
  expiringSoon: number;
  expired: number;
  noContract: number;
}

@Injectable()
export class VendorAggregator {
  private readonly logger = new Logger(VendorAggregator.name);

  constructor(private readonly prisma: PrismaService) {}

  async aggregate(
    tenantId: string,
    parameters?: ReportParametersDto,
  ): Promise<VendorRiskData> {
    this.logger.log(`Aggregating vendor risk data for tenant ${tenantId}`);

    const where: Prisma.VendorWhereInput = {
      tenant_id: tenantId,
      deleted_at: null,
    };

    if (parameters?.vendorIds?.length) {
      where.id = { in: parameters.vendorIds };
    }

    const vendors = await this.prisma.vendor.findMany({
      where,
      include: {
        assessments: {
          orderBy: { created_at: 'desc' },
          take: 1,
          select: {
            id: true,
            score: true,
            status: true,
            created_at: true,
          },
        },
        contracts: {
          where: { deleted_at: null },
          orderBy: { end_date: 'desc' },
          take: 1,
          select: {
            id: true,
            status: true,
            end_date: true,
          },
        },
        questionnaires: {
          where: { deleted_at: null },
          orderBy: { created_at: 'desc' },
          take: 1,
          select: { id: true, status: true },
        },
      },
      orderBy: { name: 'asc' },
    });

    const vendorsByTier: Record<string, number> = {};
    const vendorsByStatus: Record<string, number> = {};
    let totalRiskScore = 0;
    let scoredVendors = 0;
    let completedQuestionnaires = 0;

    const now = new Date();
    const thirtyDaysFromNow = new Date(
      now.getTime() + 30 * 24 * 60 * 60 * 1000,
    );

    const contractStatus: ContractStatusSummary = {
      active: 0,
      expiringSoon: 0,
      expired: 0,
      noContract: 0,
    };

    const vendorItems: VendorItem[] = vendors.map((v: any) => {
      const tier = v.tier ?? 'UNCLASSIFIED';
      vendorsByTier[tier] = (vendorsByTier[tier] ?? 0) + 1;
      vendorsByStatus[v.status] = (vendorsByStatus[v.status] ?? 0) + 1;

      const latestAssessment = v.assessments?.[0] ?? null;
      const rawScore = latestAssessment?.score ?? null;
      const riskScore = rawScore !== null && rawScore !== undefined ? Number(rawScore) : null;

      if (riskScore !== null) {
        totalRiskScore += riskScore;
        scoredVendors++;
      }

      const latestContract = v.contracts?.[0] ?? null;
      const latestQuestionnaire = v.questionnaires?.[0] ?? null;

      if (!latestContract?.end_date) {
        contractStatus.noContract++;
      } else {
        const expiry = new Date(latestContract.end_date);
        if (expiry < now) {
          contractStatus.expired++;
        } else if (expiry < thirtyDaysFromNow) {
          contractStatus.expiringSoon++;
        } else {
          contractStatus.active++;
        }
      }

      if (latestQuestionnaire?.status === 'COMPLETED') {
        completedQuestionnaires++;
      }

      return {
        id: v.id,
        name: v.name,
        tier,
        status: v.status,
        riskScore,
        lastAssessmentDate: latestAssessment?.created_at?.toISOString() ?? null,
        contractStatus: latestContract?.status ?? null,
        contractExpiryDate: latestContract?.end_date?.toISOString() ?? null,
        questionnaireStatus: latestQuestionnaire?.status ?? null,
        category: v.category ?? null,
        primaryContactEmail: v.primary_contact_email ?? null,
      };
    });

    return {
      generatedAt: new Date().toISOString(),
      totalVendors: vendors.length,
      vendorsByTier,
      vendorsByStatus,
      averageRiskScore:
        scoredVendors > 0
          ? Math.round((totalRiskScore / scoredVendors) * 100) / 100
          : 0,
      vendors: vendorItems,
      contractStatusSummary: contractStatus,
      questionnaireCompletionRate:
        vendors.length > 0
          ? Math.round((completedQuestionnaires / vendors.length) * 100)
          : 0,
    };
  }
}
