import { Injectable, NotFoundException, Logger } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { CreateVendorCertificateDto, UpdateVendorCertificateDto } from './dto/vendor-tprm.dto';
import { PaginationQueryDto, PaginatedResponseDto } from '../../common/dto/pagination.dto';

function computeCertStatus(expiryDate: Date): string {
  const now = new Date();
  const daysLeft = Math.floor((expiryDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
  if (daysLeft < 0) return 'EXPIRED';
  if (daysLeft <= 30) return 'EXPIRING_SOON';
  return 'VALID';
}

@Injectable()
export class VendorCertificatesService {
  private readonly logger = new Logger(VendorCertificatesService.name);

  constructor(private readonly prisma: PrismaService) {}

  async findAll(
    vendorId: string,
    tenantId: string,
    query: PaginationQueryDto,
  ): Promise<PaginatedResponseDto<any>> {
    const { skip, limit = 20 } = query;
    const where: any = { vendor_id: vendorId, tenant_id: tenantId, deleted_at: null };

    const [data, total] = await Promise.all([
      (this.prisma as any).vendorCertificate.findMany({
        where,
        skip,
        take: limit,
        orderBy: { expiry_date: 'asc' },
      }),
      (this.prisma as any).vendorCertificate.count({ where }),
    ]);

    return PaginatedResponseDto.of(data, total, query);
  }

  async create(
    vendorId: string,
    tenantId: string,
    dto: CreateVendorCertificateDto,
    createdById: string,
  ): Promise<any> {
    await this.assertVendorExists(vendorId, tenantId);

    const expiryDate = new Date(dto.expiryDate);
    const status = computeCertStatus(expiryDate);

    const cert = await (this.prisma as any).vendorCertificate.create({
      data: {
        vendor_id: vendorId,
        tenant_id: tenantId,
        certificate_type: dto.certificateType,
        status,
        issuer: dto.issuer ?? null,
        certificate_number: dto.certificateNumber ?? null,
        issued_date: new Date(dto.issuedDate),
        expiry_date: expiryDate,
        file_url: dto.fileUrl ?? null,
        notes: dto.notes ?? null,
        created_by: createdById,
        updated_at: new Date(),
      },
    });

    this.logger.log(`Certificate created: ${cert.id} for vendor ${vendorId}`);
    return cert;
  }

  async update(
    id: string,
    vendorId: string,
    tenantId: string,
    dto: UpdateVendorCertificateDto,
  ): Promise<any> {
    await this.assertCertExists(id, vendorId, tenantId);

    const updateData: any = { updated_at: new Date() };
    if (dto.certificateType) updateData.certificate_type = dto.certificateType;
    if (dto.issuer !== undefined) updateData.issuer = dto.issuer;
    if (dto.issuedDate) updateData.issued_date = new Date(dto.issuedDate);
    if (dto.fileUrl !== undefined) updateData.file_url = dto.fileUrl;
    if (dto.notes !== undefined) updateData.notes = dto.notes;
    if (dto.expiryDate) {
      const expiryDate = new Date(dto.expiryDate);
      updateData.expiry_date = expiryDate;
      updateData.status = computeCertStatus(expiryDate);
    }

    return (this.prisma as any).vendorCertificate.update({ where: { id }, data: updateData });
  }

  async remove(id: string, vendorId: string, tenantId: string): Promise<void> {
    await this.assertCertExists(id, vendorId, tenantId);
    await (this.prisma as any).vendorCertificate.update({
      where: { id },
      data: { deleted_at: new Date(), updated_at: new Date() },
    });
  }

  async getExpiring(tenantId: string, days: number): Promise<any[]> {
    const threshold = new Date();
    threshold.setDate(threshold.getDate() + days);

    return (this.prisma as any).vendorCertificate.findMany({
      where: {
        tenant_id: tenantId,
        deleted_at: null,
        status: { not: 'EXPIRED' },
        expiry_date: { lte: threshold },
      },
      include: { vendor: { select: { id: true, name: true } } },
      orderBy: { expiry_date: 'asc' },
    });
  }

  private async assertVendorExists(vendorId: string, tenantId: string): Promise<void> {
    const v = await (this.prisma as any).vendor.findFirst({
      where: { id: vendorId, tenant_id: tenantId, deleted_at: null },
    });
    if (!v) throw new NotFoundException(`Vendor ${vendorId} not found`);
  }

  private async assertCertExists(id: string, vendorId: string, tenantId: string): Promise<void> {
    const c = await (this.prisma as any).vendorCertificate.findFirst({
      where: { id, vendor_id: vendorId, tenant_id: tenantId, deleted_at: null },
    });
    if (!c) throw new NotFoundException(`Certificate ${id} not found`);
  }
}
