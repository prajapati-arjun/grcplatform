import {
  Injectable,
  NotFoundException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import {
  CreateContractDto,
  UpdateContractDto,
  RenewContractDto,
  ContractStatus,
} from './dto/create-contract.dto';
import { PaginationQueryDto, PaginatedResponseDto } from '../../common/dto/pagination.dto';

@Injectable()
export class VendorContractsService {
  private readonly logger = new Logger(VendorContractsService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Create a new vendor contract.
   */
  async create(
    vendorId: string,
    tenantId: string,
    dto: CreateContractDto,
    createdById: string,
  ): Promise<any> {
    // Validate vendor exists
    const vendor = await (this.prisma as any).vendor.findFirst({
      where: { id: vendorId, tenantId, deletedAt: null },
    });
    if (!vendor) throw new NotFoundException(`Vendor ${vendorId} not found`);

    // Validate dates
    const startDate = new Date(dto.startDate);
    const endDate = new Date(dto.endDate);
    if (endDate <= startDate) {
      throw new BadRequestException('End date must be after start date.');
    }

    const contract = await (this.prisma as any).vendorContract.create({
      data: {
        vendorId,
        tenantId,
        title: dto.title,
        description: dto.description,
        contractNumber: dto.contractNumber,
        startDate,
        endDate,
        renewalDate: dto.renewalDate ? new Date(dto.renewalDate) : null,
        value: dto.value,
        currency: dto.currency ?? 'USD',
        status: dto.status ?? ContractStatus.DRAFT,
        slaTerms: dto.slaTerms,
        dpaInPlace: dto.dpaInPlace ?? false,
        dpaSignedDate: dto.dpaSignedDate ? new Date(dto.dpaSignedDate) : null,
        notes: dto.notes,
        createdById,
      },
    });

    this.logger.log(`Contract created: ${contract.id} for vendor ${vendorId}`);
    return contract;
  }

  /**
   * List contracts for a vendor.
   */
  async findAll(
    vendorId: string,
    tenantId: string,
    query: PaginationQueryDto,
  ): Promise<PaginatedResponseDto<any>> {
    const { skip, limit = 20 } = query;

    const where: any = { vendorId, tenantId, deletedAt: null };

    const [data, total] = await Promise.all([
      (this.prisma as any).vendorContract.findMany({
        where,
        skip,
        take: limit,
        orderBy: { endDate: 'asc' },
        include: {
          createdBy: { select: { id: true, firstName: true, lastName: true } },
        },
      }),
      (this.prisma as any).vendorContract.count({ where }),
    ]);

    return PaginatedResponseDto.of(data, total, query);
  }

  /**
   * Get a single contract by ID.
   */
  async findOne(id: string, vendorId: string, tenantId: string): Promise<any> {
    const contract = await (this.prisma as any).vendorContract.findFirst({
      where: { id, vendorId, tenantId, deletedAt: null },
      include: {
        createdBy: { select: { id: true, firstName: true, lastName: true } },
        vendor: { select: { id: true, name: true } },
      },
    });

    if (!contract) throw new NotFoundException(`Contract ${id} not found`);
    return contract;
  }

  /**
   * Update a contract.
   */
  async update(
    id: string,
    vendorId: string,
    tenantId: string,
    dto: UpdateContractDto,
  ): Promise<any> {
    await this.findOne(id, vendorId, tenantId);

    const updateData: any = { ...dto, updatedAt: new Date() };

    // Convert date strings to Date objects
    if (dto.startDate) updateData.startDate = new Date(dto.startDate);
    if (dto.endDate) updateData.endDate = new Date(dto.endDate);
    if (dto.renewalDate) updateData.renewalDate = new Date(dto.renewalDate);
    if (dto.dpaSignedDate) updateData.dpaSignedDate = new Date(dto.dpaSignedDate);

    return (this.prisma as any).vendorContract.update({
      where: { id },
      data: updateData,
    });
  }

  /**
   * Soft-delete a contract.
   */
  async softDelete(id: string, vendorId: string, tenantId: string): Promise<void> {
    await this.findOne(id, vendorId, tenantId);
    await (this.prisma as any).vendorContract.update({
      where: { id },
      data: { deletedAt: new Date() },
    });
    this.logger.warn(`Contract ${id} soft-deleted`);
  }

  /**
   * Get all contracts expiring within N days across all vendors in a tenant.
   */
  async getExpiringContracts(
    tenantId: string,
    days: number,
    query: PaginationQueryDto,
  ): Promise<PaginatedResponseDto<any>> {
    const { skip, limit = 20 } = query;

    const now = new Date();
    const futureDate = new Date();
    futureDate.setDate(futureDate.getDate() + days);

    const where: any = {
      tenantId,
      deletedAt: null,
      status: { in: [ContractStatus.ACTIVE, ContractStatus.DRAFT] },
      endDate: {
        gte: now,
        lte: futureDate,
      },
    };

    const [data, total] = await Promise.all([
      (this.prisma as any).vendorContract.findMany({
        where,
        skip,
        take: limit,
        orderBy: { endDate: 'asc' },
        include: {
          vendor: { select: { id: true, name: true, tier: true } },
          createdBy: { select: { id: true, firstName: true, lastName: true } },
        },
      }),
      (this.prisma as any).vendorContract.count({ where }),
    ]);

    return PaginatedResponseDto.of(data, total, query);
  }

  /**
   * Renew a contract: mark old as RENEWED and extend the end date.
   */
  async renewContract(
    id: string,
    vendorId: string,
    tenantId: string,
    dto: RenewContractDto,
  ): Promise<any> {
    const existing = await this.findOne(id, vendorId, tenantId);

    const newEndDate = new Date(dto.newEndDate);
    if (newEndDate <= new Date(existing.endDate)) {
      throw new BadRequestException(
        'New end date must be after the current end date.',
      );
    }

    const renewed = await (this.prisma as any).vendorContract.update({
      where: { id },
      data: {
        endDate: newEndDate,
        renewalDate: null, // Reset renewal reminder
        status: ContractStatus.ACTIVE,
        notes: dto.notes
          ? `${existing.notes ? existing.notes + '\n' : ''}[Renewed] ${dto.notes}`
          : existing.notes,
        updatedAt: new Date(),
      },
    });

    this.logger.log(
      `Contract ${id} renewed until ${newEndDate.toISOString()} for vendor ${vendorId}`,
    );

    return renewed;
  }
}
