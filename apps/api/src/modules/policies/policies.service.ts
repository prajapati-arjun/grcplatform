import {
  Injectable, NotFoundException, ConflictException, BadRequestException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import type { CreatePolicyDto, UpdatePolicyDto, PolicyQueryDto, PolicyStatus } from './policies.controller';

// ── State machine: maps current status → allowed next statuses ──────────────
const ALLOWED_TRANSITIONS: Record<PolicyStatus, PolicyStatus[]> = {
  'Draft':            ['Under Review', 'Archived'],
  'Under Review':     ['Pending Approval', 'Draft', 'Archived'],
  'Pending Approval': ['Approved', 'Under Review', 'Draft'],
  'Approved':         ['Published', 'Pending Approval'],
  'Published':        ['Active', 'Archived'],
  'Active':           ['Under Review', 'Archived', 'Expired'],
  'Archived':         ['Draft'],
  'Expired':          ['Under Review', 'Archived', 'Retired'],
  'Retired':          [],
};

@Injectable()
export class PoliciesService {
  constructor(private readonly prisma: PrismaService) {}

  // ── Validate that a status transition is allowed ───────────────────────────
  private assertValidTransition(from: PolicyStatus, to: PolicyStatus): void {
    if (from === to) return;
    const allowed = ALLOWED_TRANSITIONS[from] ?? [];
    if (!allowed.includes(to)) {
      throw new BadRequestException(
        `Invalid status transition: "${from}" → "${to}". ` +
        `Allowed transitions: ${allowed.length ? allowed.join(', ') : 'none (terminal state)'}`,
      );
    }
  }

  // ── Internal helper: find one policy within an existing transaction ────────
  private async findOneInTx(
    tx: Prisma.TransactionClient,
    tenantId: string,
    id: string,
  ) {
    const record = await tx.template.findFirst({
      where: { id, tenantId, category: 'policy', deletedAt: null },
    });
    if (!record) throw new NotFoundException('Policy not found');
    return record;
  }

  async findAll(tenantId: string, query: PolicyQueryDto = {}) {
    const {
      limit = 25,
      skip = 0,
      search,
      status,
      department,
      assigneeName,
      sortBy = 'updatedAt',
      sortDir = 'desc',
    } = query;

    const baseWhere = {
      tenantId,
      category: 'policy' as const,
      deletedAt: null,
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: 'insensitive' as const } },
              { description: { contains: search, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    };

    const hasJsonFilter = !!(status || department || assigneeName);
    const fetchLimit = hasJsonFilter ? 10_000 : limit;
    const fetchSkip  = hasJsonFilter ? 0      : skip;

    return this.prisma.withTenantTransaction(tenantId, async (tx) => {
      const [rawItems, dbTotal] = await Promise.all([
        tx.template.findMany({
          where: baseWhere,
          orderBy: { [sortBy]: sortDir },
          take: fetchLimit,
          skip: fetchSkip,
        }),
        tx.template.count({ where: baseWhere }),
      ]);

      let items = rawItems;
      if (hasJsonFilter) {
        items = items.filter((t) => {
          const c = (t.content ?? {}) as Record<string, unknown>;
          if (status && c['status'] !== status) return false;
          if (department && c['department'] !== department) return false;
          if (assigneeName && c['assigneeName'] !== assigneeName) return false;
          return true;
        });
      }

      const total = hasJsonFilter ? items.length : dbTotal;
      const page  = hasJsonFilter ? items.slice(skip, skip + limit) : items;

      return { data: page, total, limit, skip };
    });
  }

  async create(
    tenantId: string,
    userId: string,
    dto: CreatePolicyDto,
  ) {
    return this.prisma.withTenantTransaction(tenantId, async (tx) => {
      // Duplicate title guard (case-insensitive within tenant)
      const existing = await tx.template.findFirst({
        where: {
          tenantId,
          category: 'policy',
          name: { equals: dto.title.trim(), mode: 'insensitive' },
          deletedAt: null,
        },
        select: { id: true },
      });
      if (existing) {
        throw new ConflictException(
          `A policy named "${dto.title}" already exists in this tenant.`,
        );
      }

      return tx.template.create({
        data: {
          tenantId,
          createdBy: userId,
          category: 'policy',
          name: dto.title.trim(),
          description: dto.description,
          content: {
            markdown:       dto.content ?? '',
            status:         dto.status ?? 'Draft',
            department:     dto.department ?? '',
            effortEstimate: dto.effortEstimate ?? '',
            assigneeName:   dto.assigneeName ?? '',
            frameworks:     dto.frameworks ?? [],
            recurrence:     dto.recurrence ?? '',
            effectiveDate:  dto.effectiveDate ?? null,
            expiryDate:     dto.expiryDate ?? null,
            reviewDate:     dto.reviewDate ?? null,
            lastEditedBy:   userId,
            version:        1,
            statusHistory:  [{ status: dto.status ?? 'Draft', changedBy: userId, changedAt: new Date().toISOString() }],
          },
          tags: dto.tags ?? [],
        },
      });
    });
  }

  async findOne(tenantId: string, id: string) {
    return this.prisma.withTenantTransaction(tenantId, async (tx) => {
      return this.findOneInTx(tx, tenantId, id);
    });
  }

  async update(
    tenantId: string,
    id: string,
    userId: string,
    dto: UpdatePolicyDto,
  ) {
    return this.prisma.withTenantTransaction(tenantId, async (tx) => {
      const existing = await this.findOneInTx(tx, tenantId, id);
      const existingContent = (existing.content ?? {}) as Record<string, unknown>;
      const currentStatus = (existingContent['status'] as PolicyStatus | undefined) ?? 'Draft';

      // Validate status transition if status is changing
      if (dto.status && dto.status !== currentStatus) {
        this.assertValidTransition(currentStatus, dto.status);
      }

      // Duplicate title guard on rename
      if (dto.title && dto.title.trim().toLowerCase() !== existing.name.toLowerCase()) {
        const dup = await tx.template.findFirst({
          where: {
            tenantId,
            category: 'policy',
            name: { equals: dto.title.trim(), mode: 'insensitive' },
            deletedAt: null,
            id: { not: id },
          },
          select: { id: true },
        });
        if (dup) {
          throw new ConflictException(
            `A policy named "${dto.title}" already exists in this tenant.`,
          );
        }
      }

      const contentPatch: Record<string, unknown> = { ...existingContent };
      if (dto.content !== undefined)        contentPatch['markdown']        = dto.content;
      if (dto.status !== undefined)         contentPatch['status']          = dto.status;
      if (dto.department !== undefined)     contentPatch['department']      = dto.department;
      if (dto.effortEstimate !== undefined) contentPatch['effortEstimate']  = dto.effortEstimate;
      if (dto.assigneeName !== undefined)   contentPatch['assigneeName']    = dto.assigneeName;
      if (dto.frameworks !== undefined)     contentPatch['frameworks']      = dto.frameworks;
      if (dto.recurrence !== undefined)     contentPatch['recurrence']      = dto.recurrence;
      if (dto.effectiveDate !== undefined)  contentPatch['effectiveDate']   = dto.effectiveDate;
      if (dto.expiryDate !== undefined)     contentPatch['expiryDate']      = dto.expiryDate;
      if (dto.reviewDate !== undefined)     contentPatch['reviewDate']      = dto.reviewDate;
      contentPatch['lastEditedBy'] = userId;

      // Auto-increment version on each update
      contentPatch['version'] = ((existingContent['version'] as number | undefined) ?? 1) + 1;

      // Append to status history when the status changes
      if (dto.status && dto.status !== currentStatus) {
        const history = Array.isArray(existingContent['statusHistory'])
          ? existingContent['statusHistory'] as unknown[]
          : [];
        contentPatch['statusHistory'] = [
          ...history,
          { status: dto.status, changedBy: userId, changedAt: new Date().toISOString(), previousStatus: currentStatus },
        ];
      }

      return tx.template.update({
        where: { id, tenantId },
        data: {
          ...(dto.title ? { name: dto.title.trim() } : {}),
          ...(dto.description !== undefined ? { description: dto.description } : {}),
          ...(dto.tags !== undefined ? { tags: dto.tags } : {}),
          content: contentPatch as any,
          updatedAt: new Date(),
        },
      });
    });
  }

  async remove(tenantId: string, id: string, userId: string) {
    return this.prisma.withTenantTransaction(tenantId, async (tx) => {
      const record = await this.findOneInTx(tx, tenantId, id);
      const existingContent = (record.content ?? {}) as Record<string, unknown>;
      const now = new Date();

      await tx.template.update({
        where: { id, tenantId },
        data: {
          deletedAt: now,
          isActive: false,
          content: {
            ...existingContent,
            deletedBy: userId,
            deletedAt: now.toISOString(),
          },
        },
      });
      return { success: true, message: 'Policy deleted successfully' };
    });
  }
}
