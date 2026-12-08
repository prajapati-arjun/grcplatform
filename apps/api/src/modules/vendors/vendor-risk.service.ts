import { Injectable, NotFoundException, Logger } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { CreateVendorRiskAssessmentDto } from './dto/vendor-tprm.dto';

const LIKELIHOOD_MAP: Record<number, string> = { 1: 'RARE', 2: 'UNLIKELY', 3: 'POSSIBLE', 4: 'LIKELY', 5: 'ALMOST_CERTAIN' };
const IMPACT_MAP: Record<number, string> = { 1: 'NEGLIGIBLE', 2: 'MINOR', 3: 'MODERATE', 4: 'MAJOR', 5: 'CATASTROPHIC' };

function scoreToRating(score: number): string {
  if (score <= 4) return 'LOW';
  if (score <= 9) return 'MEDIUM';
  if (score <= 16) return 'HIGH';
  return 'CRITICAL';
}

@Injectable()
export class VendorRiskService {
  private readonly logger = new Logger(VendorRiskService.name);

  constructor(private readonly prisma: PrismaService) {}

  async getLatest(vendorId: string, tenantId: string): Promise<any> {
    return (this.prisma as any).vendorRiskAssessment.findFirst({
      where: { vendor_id: vendorId, tenant_id: tenantId },
      orderBy: { created_at: 'desc' },
      include: {
        assessed_by: { select: { id: true, first_name: true, last_name: true } },
      },
    });
  }

  async getHistory(vendorId: string, tenantId: string): Promise<any[]> {
    return (this.prisma as any).vendorRiskAssessment.findMany({
      where: { vendor_id: vendorId, tenant_id: tenantId },
      orderBy: { created_at: 'desc' },
      include: {
        assessed_by: { select: { id: true, first_name: true, last_name: true } },
      },
    });
  }

  async create(
    vendorId: string,
    tenantId: string,
    dto: CreateVendorRiskAssessmentDto,
    assessedById: string,
  ): Promise<any> {
    await this.assertVendorExists(vendorId, tenantId);

    const inherentScore = dto.inherentLikelihood * dto.inherentImpact;
    const residualScore = dto.residualLikelihood * dto.residualImpact;
    const inherentRating = scoreToRating(inherentScore);
    const residualRating = scoreToRating(residualScore);

    // Increment version
    const latest = await this.getLatest(vendorId, tenantId);
    const version = latest ? latest.version + 1 : 1;

    const assessment = await (this.prisma as any).vendorRiskAssessment.create({
      data: {
        vendor_id: vendorId,
        tenant_id: tenantId,
        assessed_by_id: assessedById,
        version,
        inherent_likelihood: dto.inherentLikelihood,
        inherent_impact: dto.inherentImpact,
        inherent_score: inherentScore,
        inherent_rating: inherentRating,
        residual_likelihood: dto.residualLikelihood,
        residual_impact: dto.residualImpact,
        residual_score: residualScore,
        residual_rating: residualRating,
        controls_applied: dto.controlsApplied ?? [],
        notes: dto.notes ?? null,
        next_review_date: dto.nextReviewDate ? new Date(dto.nextReviewDate) : null,
        updated_at: new Date(),
      },
    });

    // Update vendor's overall risk rating
    await (this.prisma as any).vendor.update({
      where: { id: vendorId },
      data: {
        overall_risk_rating: residualRating,
        risk_last_reviewed_at: new Date(),
        updated_at: new Date(),
        updated_by: assessedById,
      },
    });

    this.logger.log(`Risk assessment v${version} created for vendor ${vendorId}: ${residualRating}`);
    return assessment;
  }

  private async assertVendorExists(vendorId: string, tenantId: string): Promise<void> {
    const v = await (this.prisma as any).vendor.findFirst({
      where: { id: vendorId, tenant_id: tenantId, deleted_at: null },
    });
    if (!v) throw new NotFoundException(`Vendor ${vendorId} not found`);
  }
}
