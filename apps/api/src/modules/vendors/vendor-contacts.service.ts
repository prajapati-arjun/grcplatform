import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { CreateVendorContactDto, UpdateVendorContactDto } from './dto/vendor-tprm.dto';

@Injectable()
export class VendorContactsService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(vendorId: string, tenantId: string): Promise<any[]> {
    return (this.prisma as any).vendorContact.findMany({
      where: { vendor_id: vendorId, tenant_id: tenantId, deleted_at: null },
      orderBy: [{ is_primary: 'desc' }, { created_at: 'asc' }],
    });
  }

  async create(vendorId: string, tenantId: string, dto: CreateVendorContactDto): Promise<any> {
    await this.assertVendorExists(vendorId, tenantId);

    if (dto.isPrimary) {
      await (this.prisma as any).vendorContact.updateMany({
        where: { vendor_id: vendorId, tenant_id: tenantId, deleted_at: null },
        data: { is_primary: false },
      });
    }

    return (this.prisma as any).vendorContact.create({
      data: {
        vendor_id: vendorId,
        tenant_id: tenantId,
        name: dto.name,
        title: dto.title ?? null,
        email: dto.email,
        phone: dto.phone ?? null,
        is_primary: dto.isPrimary ?? false,
        updated_at: new Date(),
      },
    });
  }

  async update(id: string, vendorId: string, tenantId: string, dto: UpdateVendorContactDto): Promise<any> {
    await this.assertContactExists(id, vendorId, tenantId);

    if (dto.isPrimary) {
      await (this.prisma as any).vendorContact.updateMany({
        where: { vendor_id: vendorId, tenant_id: tenantId, deleted_at: null, id: { not: id } },
        data: { is_primary: false },
      });
    }

    return (this.prisma as any).vendorContact.update({
      where: { id },
      data: {
        ...(dto.name !== undefined && { name: dto.name }),
        ...(dto.title !== undefined && { title: dto.title }),
        ...(dto.email !== undefined && { email: dto.email }),
        ...(dto.phone !== undefined && { phone: dto.phone }),
        ...(dto.isPrimary !== undefined && { is_primary: dto.isPrimary }),
        updated_at: new Date(),
      },
    });
  }

  async remove(id: string, vendorId: string, tenantId: string): Promise<void> {
    await this.assertContactExists(id, vendorId, tenantId);
    await (this.prisma as any).vendorContact.update({
      where: { id },
      data: { deleted_at: new Date(), updated_at: new Date() },
    });
  }

  private async assertVendorExists(vendorId: string, tenantId: string): Promise<void> {
    const v = await (this.prisma as any).vendor.findFirst({
      where: { id: vendorId, tenant_id: tenantId, deleted_at: null },
    });
    if (!v) throw new NotFoundException(`Vendor ${vendorId} not found`);
  }

  private async assertContactExists(id: string, vendorId: string, tenantId: string): Promise<void> {
    const c = await (this.prisma as any).vendorContact.findFirst({
      where: { id, vendor_id: vendorId, tenant_id: tenantId, deleted_at: null },
    });
    if (!c) throw new NotFoundException(`Contact ${id} not found`);
  }
}
