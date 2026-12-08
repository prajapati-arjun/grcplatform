import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { UpsertVendorComplianceMappingDto, VendorComplianceFramework } from './dto/vendor-tprm.dto';

@Injectable()
export class VendorComplianceService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(vendorId: string, tenantId: string): Promise<any[]> {
    return (this.prisma as any).vendorComplianceMapping.findMany({
      where: { vendor_id: vendorId, tenant_id: tenantId },
      orderBy: { framework: 'asc' },
    });
  }

  async upsert(
    vendorId: string,
    tenantId: string,
    framework: VendorComplianceFramework,
    dto: UpsertVendorComplianceMappingDto,
    userId: string,
  ): Promise<any> {
    await this.assertVendorExists(vendorId, tenantId);

    return (this.prisma as any).vendorComplianceMapping.upsert({
      where: {
        tenant_id_vendor_id_framework: {
          tenant_id: tenantId,
          vendor_id: vendorId,
          framework,
        },
      },
      update: {
        coverage_status: dto.coverageStatus,
        notes: dto.notes ?? null,
        evidence_url: dto.evidenceUrl ?? null,
        reviewed_at: dto.reviewedAt ? new Date(dto.reviewedAt) : null,
        next_review_date: dto.nextReviewDate ? new Date(dto.nextReviewDate) : null,
        updated_at: new Date(),
      },
      create: {
        tenant_id: tenantId,
        vendor_id: vendorId,
        framework,
        coverage_status: dto.coverageStatus,
        notes: dto.notes ?? null,
        evidence_url: dto.evidenceUrl ?? null,
        reviewed_at: dto.reviewedAt ? new Date(dto.reviewedAt) : null,
        next_review_date: dto.nextReviewDate ? new Date(dto.nextReviewDate) : null,
        created_by: userId,
        updated_at: new Date(),
      },
    });
  }

  private async assertVendorExists(vendorId: string, tenantId: string): Promise<void> {
    const v = await (this.prisma as any).vendor.findFirst({
      where: { id: vendorId, tenant_id: tenantId, deleted_at: null },
    });
    if (!v) throw new NotFoundException(`Vendor ${vendorId} not found`);
  }
}
