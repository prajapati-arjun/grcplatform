import {
  Injectable,
  NotFoundException,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { CreateScorecardDto, UpdateScorecardDto } from './dto/create-scorecard.dto';
import { PaginationQueryDto, PaginatedResponseDto } from '../../common/dto/pagination.dto';
import { QuestionDomain } from './data/questionnaire-templates';

/**
 * Default dimension weights for the vendor scorecard.
 * These weights determine how each dimension contributes to the overall score.
 */
const DIMENSION_WEIGHTS = {
  security: 0.35,
  privacy: 0.25,
  compliance: 0.25,
  businessContinuity: 0.15,
};

/**
 * Map questionnaire domains to scorecard dimensions.
 */
const DOMAIN_TO_DIMENSION: Record<string, keyof typeof DIMENSION_WEIGHTS> = {
  [QuestionDomain.ACCESS_CONTROL]: 'security',
  [QuestionDomain.NETWORK_SECURITY]: 'security',
  [QuestionDomain.APPLICATION_SECURITY]: 'security',
  [QuestionDomain.ENCRYPTION]: 'security',
  [QuestionDomain.VULNERABILITY_MANAGEMENT]: 'security',
  [QuestionDomain.THREAT_MANAGEMENT]: 'security',
  [QuestionDomain.INFRASTRUCTURE]: 'security',
  [QuestionDomain.IDENTITY]: 'security',
  [QuestionDomain.LOGGING]: 'security',
  [QuestionDomain.DATA_PRIVACY]: 'privacy',
  [QuestionDomain.DATA_SECURITY]: 'privacy',
  [QuestionDomain.MOBILE]: 'privacy',
  [QuestionDomain.COMPLIANCE]: 'compliance',
  [QuestionDomain.AUDIT]: 'compliance',
  [QuestionDomain.GOVERNANCE]: 'compliance',
  [QuestionDomain.RISK_MANAGEMENT]: 'compliance',
  [QuestionDomain.CHANGE_MANAGEMENT]: 'compliance',
  [QuestionDomain.OPERATIONS]: 'compliance',
  [QuestionDomain.SUPPLY_CHAIN]: 'compliance',
  [QuestionDomain.BUSINESS_CONTINUITY]: 'businessContinuity',
  [QuestionDomain.ASSET_MANAGEMENT]: 'businessContinuity',
  [QuestionDomain.INCIDENT_MANAGEMENT]: 'businessContinuity',
};

@Injectable()
export class VendorScorecardsService {
  private readonly logger = new Logger(VendorScorecardsService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Calculate a new scorecard for a vendor based on the latest scored questionnaire(s)
   * and any manual assessment data.
   */
  async calculateScorecard(
    vendorId: string,
    tenantId: string,
    createdById: string,
  ): Promise<any> {
    const vendor = await (this.prisma as any).vendor.findFirst({
      where: { id: vendorId, tenantId, deletedAt: null },
    });
    if (!vendor) throw new NotFoundException(`Vendor ${vendorId} not found`);

    // Fetch the most recent scored questionnaires for this vendor
    const scoredQuestionnaires = await (this.prisma as any).vendorQuestionnaire.findMany({
      where: { vendorId, tenantId, status: 'SCORED' },
      orderBy: { scoredAt: 'desc' },
      take: 5, // Consider last 5 scored questionnaires
    });

    // Fetch the latest assessment scores
    const latestAssessment = await (this.prisma as any).vendorAssessment.findFirst({
      where: { vendorId },
      orderBy: { createdAt: 'desc' },
    });

    // Aggregate dimension scores from questionnaire domain scores
    const dimensionAggregates: Record<string, { total: number; count: number }> = {
      security: { total: 0, count: 0 },
      privacy: { total: 0, count: 0 },
      compliance: { total: 0, count: 0 },
      businessContinuity: { total: 0, count: 0 },
    };

    for (const q of scoredQuestionnaires) {
      if (!q.domainScores) continue;
      const domainScores =
        typeof q.domainScores === 'string'
          ? JSON.parse(q.domainScores)
          : q.domainScores;

      for (const [domain, scoreData] of Object.entries(domainScores) as [string, any][]) {
        const dimension = DOMAIN_TO_DIMENSION[domain];
        if (dimension && scoreData?.score !== undefined) {
          dimensionAggregates[dimension].total += scoreData.score;
          dimensionAggregates[dimension].count += 1;
        }
      }
    }

    // If we have assessment data, incorporate the assessment score as a general signal
    if (latestAssessment?.score) {
      // Spread assessment score across all dimensions as a baseline
      for (const dim of Object.keys(dimensionAggregates)) {
        dimensionAggregates[dim].total += latestAssessment.score;
        dimensionAggregates[dim].count += 1;
      }
    }

    // Compute per-dimension averages
    const securityScore = this.avgOrDefault(dimensionAggregates.security);
    const privacyScore = this.avgOrDefault(dimensionAggregates.privacy);
    const complianceScore = this.avgOrDefault(dimensionAggregates.compliance);
    const businessContinuityScore = this.avgOrDefault(dimensionAggregates.businessContinuity);

    // Compute weighted overall score
    const overallScore = Math.round(
      securityScore * DIMENSION_WEIGHTS.security +
        privacyScore * DIMENSION_WEIGHTS.privacy +
        complianceScore * DIMENSION_WEIGHTS.compliance +
        businessContinuityScore * DIMENSION_WEIGHTS.businessContinuity,
    );

    const riskLevel = this.deriveRiskLevel(overallScore);

    const scorecard = await (this.prisma as any).vendorScorecard.create({
      data: {
        vendorId,
        tenantId,
        securityScore,
        privacyScore,
        complianceScore,
        businessContinuityScore,
        overallScore,
        riskLevel,
        dimensions: {
          security: { score: securityScore, weight: DIMENSION_WEIGHTS.security },
          privacy: { score: privacyScore, weight: DIMENSION_WEIGHTS.privacy },
          compliance: { score: complianceScore, weight: DIMENSION_WEIGHTS.compliance },
          businessContinuity: {
            score: businessContinuityScore,
            weight: DIMENSION_WEIGHTS.businessContinuity,
          },
        },
        questionnairesUsed: scoredQuestionnaires.map((q: any) => q.id),
        assessmentId: latestAssessment?.id ?? null,
        createdById,
      },
    });

    this.logger.log(
      `Scorecard calculated for vendor ${vendorId}: overall=${overallScore} risk=${riskLevel}`,
    );

    return scorecard;
  }

  /**
   * Create a manual scorecard with explicit dimension scores.
   */
  async create(
    vendorId: string,
    tenantId: string,
    dto: CreateScorecardDto,
    createdById: string,
  ): Promise<any> {
    const vendor = await (this.prisma as any).vendor.findFirst({
      where: { id: vendorId, tenantId, deletedAt: null },
    });
    if (!vendor) throw new NotFoundException(`Vendor ${vendorId} not found`);

    const securityScore = dto.securityScore ?? 0;
    const privacyScore = dto.privacyScore ?? 0;
    const complianceScore = dto.complianceScore ?? 0;
    const businessContinuityScore = dto.businessContinuityScore ?? 0;

    const overallScore = Math.round(
      securityScore * DIMENSION_WEIGHTS.security +
        privacyScore * DIMENSION_WEIGHTS.privacy +
        complianceScore * DIMENSION_WEIGHTS.compliance +
        businessContinuityScore * DIMENSION_WEIGHTS.businessContinuity,
    );

    const riskLevel = this.deriveRiskLevel(overallScore);

    return (this.prisma as any).vendorScorecard.create({
      data: {
        vendorId,
        tenantId,
        securityScore,
        privacyScore,
        complianceScore,
        businessContinuityScore,
        overallScore,
        riskLevel,
        dimensions: {
          security: { score: securityScore, weight: DIMENSION_WEIGHTS.security },
          privacy: { score: privacyScore, weight: DIMENSION_WEIGHTS.privacy },
          compliance: { score: complianceScore, weight: DIMENSION_WEIGHTS.compliance },
          businessContinuity: {
            score: businessContinuityScore,
            weight: DIMENSION_WEIGHTS.businessContinuity,
          },
        },
        notes: dto.notes,
        createdById,
      },
    });
  }

  /**
   * List scorecards for a vendor.
   */
  async findAll(
    vendorId: string,
    tenantId: string,
    query: PaginationQueryDto,
  ): Promise<PaginatedResponseDto<any>> {
    const { skip, limit = 20 } = query;

    const where = { vendorId, tenantId };

    const [data, total] = await Promise.all([
      (this.prisma as any).vendorScorecard.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          createdBy: { select: { id: true, firstName: true, lastName: true } },
        },
      }),
      (this.prisma as any).vendorScorecard.count({ where }),
    ]);

    return PaginatedResponseDto.of(data, total, query);
  }

  /**
   * Get a single scorecard by ID.
   */
  async findOne(id: string, vendorId: string, tenantId: string): Promise<any> {
    const scorecard = await (this.prisma as any).vendorScorecard.findFirst({
      where: { id, vendorId, tenantId },
      include: {
        createdBy: { select: { id: true, firstName: true, lastName: true } },
        vendor: { select: { id: true, name: true, tier: true } },
      },
    });

    if (!scorecard) throw new NotFoundException(`Scorecard ${id} not found`);
    return scorecard;
  }

  /**
   * Get score history (trend over time) for a vendor.
   */
  async getScoreHistory(
    vendorId: string,
    tenantId: string,
  ): Promise<any[]> {
    const vendor = await (this.prisma as any).vendor.findFirst({
      where: { id: vendorId, tenantId, deletedAt: null },
    });
    if (!vendor) throw new NotFoundException(`Vendor ${vendorId} not found`);

    const scorecards = await (this.prisma as any).vendorScorecard.findMany({
      where: { vendorId, tenantId },
      orderBy: { createdAt: 'asc' },
      select: {
        id: true,
        overallScore: true,
        securityScore: true,
        privacyScore: true,
        complianceScore: true,
        businessContinuityScore: true,
        riskLevel: true,
        createdAt: true,
      },
    });

    return scorecards;
  }

  /**
   * Get a risk matrix of all vendors in a tenant.
   * Returns each vendor with their latest scorecard plotted by likelihood (inverse of score)
   * and impact (based on vendor tier).
   */
  async getVendorRiskMatrix(tenantId: string): Promise<any[]> {
    // Get all active vendors with their latest scorecard
    const vendors = await (this.prisma as any).vendor.findMany({
      where: { tenantId, deletedAt: null },
      select: {
        id: true,
        name: true,
        tier: true,
        status: true,
      },
    });

    const result: any[] = [];

    for (const vendor of vendors) {
      const latestScorecard = await (this.prisma as any).vendorScorecard.findFirst({
        where: { vendorId: vendor.id, tenantId },
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          overallScore: true,
          riskLevel: true,
          securityScore: true,
          privacyScore: true,
          complianceScore: true,
          businessContinuityScore: true,
          createdAt: true,
        },
      });

      // Map vendor tier to impact level (1-5)
      const impact = this.tierToImpact(vendor.tier);
      // Map score to likelihood (inverse: low score = high likelihood of risk)
      const likelihood = latestScorecard
        ? Math.max(1, Math.round(5 - (latestScorecard.overallScore / 100) * 4))
        : 3; // Default mid-range if no scorecard

      result.push({
        vendor: {
          id: vendor.id,
          name: vendor.name,
          tier: vendor.tier,
          status: vendor.status,
        },
        scorecard: latestScorecard,
        riskMatrix: {
          impact,
          likelihood,
          riskScore: impact * likelihood,
          riskLevel: latestScorecard?.riskLevel ?? 'UNKNOWN',
        },
      });
    }

    // Sort by risk score descending (highest risk first)
    result.sort((a, b) => b.riskMatrix.riskScore - a.riskMatrix.riskScore);

    return result;
  }

  private avgOrDefault(agg: { total: number; count: number }, defaultVal = 50): number {
    return agg.count > 0 ? Math.round(agg.total / agg.count) : defaultVal;
  }

  private deriveRiskLevel(score: number): string {
    if (score >= 85) return 'LOW';
    if (score >= 70) return 'MEDIUM';
    if (score >= 50) return 'HIGH';
    return 'CRITICAL';
  }

  private tierToImpact(tier: string | null): number {
    switch (tier) {
      case 'CRITICAL':
        return 5;
      case 'HIGH':
        return 4;
      case 'MEDIUM':
        return 3;
      case 'LOW':
        return 2;
      default:
        return 3;
    }
  }
}
