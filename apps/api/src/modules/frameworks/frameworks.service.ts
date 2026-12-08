import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
  ForbiddenException,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { ImportFrameworkDto } from './dto/import-framework.dto';
import { CreateCustomFrameworkDto } from './dto/create-framework.dto';
import { AddRequirementDto, UpdateRequirementDto } from './dto/add-requirement.dto';
import { AddAuditDto } from './dto/add-audit.dto';
import { ManageEntitiesDto } from './dto/manage-entities.dto';
import { PaginationQueryDto, PaginatedResponseDto } from '../../common/dto/pagination.dto';

@Injectable()
export class FrameworksService {
  private readonly logger = new Logger(FrameworksService.name);

  constructor(private readonly prisma: PrismaService) {}

  // ── My Frameworks (adopted by tenant) ───────────────────────

  async findMyFrameworks(
    tenantId: string,
    query: PaginationQueryDto & { status?: 'active' | 'inactive' | 'all' },
  ): Promise<PaginatedResponseDto<any>> {
    const { skip, limit = 20 } = query;

    // Default to enabled frameworks only; `all` surfaces disabled ones too so
    // the UI can offer a re-enable toggle, `inactive` lists only disabled ones.
    const where: any = { tenant_id: tenantId };
    if (query.status === 'inactive') where.is_active = false;
    else if (query.status !== 'all') where.is_active = true;

    const [data, total] = await Promise.all([
      (this.prisma as any).tenantFramework.findMany({
        where,
        skip,
        take: limit,
        orderBy: { adopted_at: 'desc' },
        include: {
          framework: {
            include: {
              _count: { select: { requirements: true } },
            },
          },
        },
      }),
      (this.prisma as any).tenantFramework.count({ where }),
    ]);

    if (data.length === 0) {
      return PaginatedResponseDto.of([], total, query);
    }

    const frameworkIds: string[] = data.map((tf: any) => tf.framework.id);

    // Batch: get all unique (framework_id, requirement_id) pairs mapped for this tenant
    // avoids N+1 queries (was: 2 queries per framework)
    const allMappings = await (this.prisma as any).requirementMapping.findMany({
      where: {
        tenant_id: tenantId,
        requirement: { framework_id: { in: frameworkIds } },
      },
      select: {
        requirement_id: true,
        requirement: { select: { framework_id: true } },
      },
    });

    // Build map: frameworkId → Set<requirementId>
    const mappedByFw = new Map<string, Set<string>>();
    for (const m of allMappings) {
      const fwId: string = m.requirement?.framework_id;
      if (!fwId) continue;
      if (!mappedByFw.has(fwId)) mappedByFw.set(fwId, new Set());
      mappedByFw.get(fwId)!.add(m.requirement_id);
    }

    const enriched = data.map((tf: any) => {
      const fw = tf.framework;
      const totalReqs = fw._count?.requirements ?? 0;
      const uniqueMapped = mappedByFw.get(fw.id)?.size ?? 0;
      const compliancePct =
        totalReqs > 0 ? Math.round((uniqueMapped / totalReqs) * 100) : 0;

      return {
        id: fw.id,
        tenantFrameworkId: tf.id,
        name: fw.name,
        shortName: fw.short_name ?? fw.code,
        category: fw.category,
        description: fw.description,
        isCustom: fw.is_custom,
        isActive: tf.is_active,
        entities: tf.entities ?? ['Organization Wide'],
        nextAuditDate: tf.next_audit_date,
        adoptedAt: tf.adopted_at,
        totalRequirements: totalReqs,
        compliancePct,
        policiesPct: 0,
        evidenceTasksPct: 0,
        automatedTestsPct: 0,
      };
    });

    return PaginatedResponseDto.of(enriched, total, query);
  }

  // ── Frameworks Library (global + not yet adopted) ──────────

  async findLibrary(
    tenantId: string,
    query: PaginationQueryDto & { search?: string; category?: string },
  ): Promise<PaginatedResponseDto<any>> {
    const { skip, limit = 6 } = query;

    const adopted = await (this.prisma as any).tenantFramework.findMany({
      where: { tenant_id: tenantId, is_active: true },
      select: { framework_id: true },
    });
    const adoptedIds = adopted.map((a: any) => a.framework_id);

    const where: any = {
      deleted_at: null,
      is_global: true,
      ...(adoptedIds.length ? { id: { notIn: adoptedIds } } : {}),
    };

    if (query.search) {
      where.OR = [
        { name: { contains: query.search, mode: 'insensitive' } },
        { short_name: { contains: query.search, mode: 'insensitive' } },
        { description: { contains: query.search, mode: 'insensitive' } },
      ];
    }
    if (query.category) {
      where.category = query.category;
    }

    const [data, total] = await Promise.all([
      (this.prisma as any).framework.findMany({
        where,
        skip,
        take: limit,
        orderBy: { name: 'asc' },
        include: {
          _count: { select: { requirements: true } },
        },
      }),
      (this.prisma as any).framework.count({ where }),
    ]);

    if (data.length === 0) {
      return PaginatedResponseDto.of([], total, query);
    }

    const frameworkIds: string[] = data.map((fw: any) => fw.id);
    const allMappings = await (this.prisma as any).requirementMapping.findMany({
      where: {
        tenant_id: tenantId,
        requirement: { framework_id: { in: frameworkIds } },
      },
      select: {
        requirement_id: true,
        requirement: { select: { framework_id: true } },
      },
    });
    const mappedByFw = new Map<string, Set<string>>();
    for (const m of allMappings) {
      const fwId: string = m.requirement?.framework_id;
      if (!fwId) continue;
      if (!mappedByFw.has(fwId)) mappedByFw.set(fwId, new Set());
      mappedByFw.get(fwId)!.add(m.requirement_id);
    }

    const enriched = data.map((fw: any) => {
      const totalReqs = fw._count?.requirements ?? 0;
      const uniqueMapped = mappedByFw.get(fw.id)?.size ?? 0;
      const compliancePct =
        totalReqs > 0 ? Math.round((uniqueMapped / totalReqs) * 100) : 0;
      return {
        id: fw.id,
        name: fw.name,
        shortName: fw.short_name ?? fw.code,
        category: fw.category,
        description: fw.description,
        totalRequirements: totalReqs,
        compliancePct,
        isPremium: false,
        isAdopted: false,
      };
    });

    return PaginatedResponseDto.of(enriched, total, query);
  }

  // ── Adopt a library framework ────────────────────────────────

  async adoptFramework(frameworkId: string, tenantId: string, entities: string[] = ['Organization Wide']): Promise<any> {
    const fw = await (this.prisma as any).framework.findFirst({
      where: { id: frameworkId, is_global: true, deleted_at: null },
    });
    if (!fw) throw new NotFoundException(`Framework ${frameworkId} not found in library`);

    const existing = await (this.prisma as any).tenantFramework.findUnique({
      where: { tenant_id_framework_id: { tenant_id: tenantId, framework_id: frameworkId } },
    });

    if (existing) {
      if (existing.is_active) throw new ConflictException('Framework already adopted');
      return (this.prisma as any).tenantFramework.update({
        where: { id: existing.id },
        data: { is_active: true, entities },
      });
    }

    return (this.prisma as any).tenantFramework.create({
      data: { tenant_id: tenantId, framework_id: frameworkId, entities },
    });
  }

  // ── Enable / disable an adopted framework for the tenant ─────

  async setFrameworkEnabled(
    frameworkId: string,
    tenantId: string,
    isActive: boolean,
  ): Promise<any> {
    const fw = await (this.prisma as any).framework.findFirst({
      where: {
        id: frameworkId,
        deleted_at: null,
        OR: [{ tenant_id: tenantId }, { is_global: true }],
      },
      select: { id: true, name: true },
    });
    if (!fw) throw new NotFoundException(`Framework ${frameworkId} not found`);

    const tf = await (this.prisma as any).tenantFramework.findUnique({
      where: { tenant_id_framework_id: { tenant_id: tenantId, framework_id: frameworkId } },
    });
    if (!tf) throw new NotFoundException('Framework not adopted by this tenant');

    const updated = await (this.prisma as any).tenantFramework.update({
      where: { id: tf.id },
      data: { is_active: isActive },
    });

    this.logger.log(
      `Framework "${fw.name}" ${isActive ? 'enabled' : 'disabled'} for tenant ${tenantId}`,
    );

    return {
      id: frameworkId,
      tenantFrameworkId: updated.id,
      isActive: updated.is_active,
    };
  }

  // ── Create custom framework ──────────────────────────────────

  async createCustomFramework(
    dto: CreateCustomFrameworkDto,
    tenantId: string,
    userId: string,
  ): Promise<any> {
    const code = `CUSTOM-${tenantId.substring(0, 8).toUpperCase()}-${Date.now()}`;
    const version = dto.version ?? '1.0';

    const framework = await (this.prisma as any).framework.create({
      data: {
        code,
        name: dto.name,
        short_name: dto.shortName ?? dto.name.substring(0, 10).toUpperCase().replace(/\s+/g, ''),
        version,
        description: dto.description,
        category: dto.category ?? 'CUSTOM',
        is_custom: true,
        is_global: false,
        tenant_id: tenantId,
        imported_by_id: userId,
        metadata: {
          publisher: dto.publisher,
          industry: dto.industry,
          jurisdiction: dto.jurisdiction,
          country: dto.country,
          effectiveDate: dto.effectiveDate,
          expiryDate: dto.expiryDate,
          reviewDate: dto.reviewDate,
          owner: dto.owner,
          tags: dto.tags ?? [],
        },
      },
    });

    const entities = dto.entities ?? ['Organization Wide'];
    await (this.prisma as any).tenantFramework.create({
      data: { tenant_id: tenantId, framework_id: framework.id, entities },
    });

    this.logger.log(`Custom framework "${framework.name}" created by ${userId} in tenant ${tenantId}`);
    return this.getFrameworkDetail(framework.id, tenantId);
  }

  // ── Framework detail ─────────────────────────────────────────

  async getFrameworkDetail(frameworkId: string, tenantId: string): Promise<any> {
    const fw = await (this.prisma as any).framework.findFirst({
      where: {
        id: frameworkId,
        deleted_at: null,
        OR: [{ tenant_id: tenantId }, { is_global: true }],
      },
      include: { _count: { select: { requirements: true } } },
    });
    if (!fw) throw new NotFoundException(`Framework ${frameworkId} not found`);

    const tf = await (this.prisma as any).tenantFramework.findUnique({
      where: { tenant_id_framework_id: { tenant_id: tenantId, framework_id: frameworkId } },
    });

    const nextAudit = await (this.prisma as any).frameworkAudit.findFirst({
      where: {
        tenant_id: tenantId,
        framework_id: frameworkId,
        audit_date: { gte: new Date() },
      },
      orderBy: { audit_date: 'asc' },
    });

    return {
      id: fw.id,
      name: fw.name,
      shortName: fw.short_name ?? fw.code,
      category: fw.category,
      version: fw.version,
      description: fw.description,
      isCustom: fw.is_custom,
      isArchived: !!fw.archived_at,
      entities: tf?.entities ?? ['Organization Wide'],
      nextAuditDate: nextAudit?.audit_date ?? tf?.next_audit_date ?? null,
      totalRequirements: fw._count?.requirements ?? 0,
      adoptedAt: tf?.adopted_at ?? null,
      metadata: fw.metadata ?? {},
    };
  }

  // ── Framework requirements (grouped by domain/category) ─────

  async getRequirementsGrouped(
    frameworkId: string,
    tenantId: string,
    query: PaginationQueryDto & { search?: string; scope?: string },
  ): Promise<any> {
    await this.getFrameworkDetail(frameworkId, tenantId);

    // Fetch the full requirement set (all nesting levels) so sub-requirements
    // can be rendered under their parent. Filtering by search/scope happens
    // in-memory below so a matching child keeps its ancestor chain visible.
    const requirements = await (this.prisma as any).requirement.findMany({
      where: { framework_id: frameworkId },
      orderBy: [{ sort_order: 'asc' }, { code: 'asc' }],
      include: {
        _count: { select: { requirement_mappings: true } },
        tenant_scopes: { where: { tenant_id: tenantId } },
        requirement_mappings: {
          where: { tenant_id: tenantId },
          include: {
            control: { select: { id: true, code: true, title: true, status: true } },
          },
          take: 10,
        },
      },
    });

    const toItem = (req: any) => {
      const scope = req.tenant_scopes?.[0];
      return {
        id: req.id,
        code: req.code,
        title: req.title,
        description: req.description,
        domain: req.domain,
        parentId: req.parent_id ?? null,
        sortOrder: req.sort_order,
        isInScope: scope ? scope.is_in_scope : true,
        controls: req.requirement_mappings.map((m: any) => ({
          id: m.control.id,
          code: m.control.code,
          title: m.control.title,
          status: m.control.status,
        })),
        mappingCount: req._count?.requirement_mappings ?? 0,
        children: [] as any[],
      };
    };

    // Build id → node map then wire up the parent/child tree.
    const nodeById = new Map<string, any>();
    for (const req of requirements) nodeById.set(req.id, toItem(req));

    const roots: any[] = [];
    for (const req of requirements) {
      const node = nodeById.get(req.id);
      const parent = req.parent_id ? nodeById.get(req.parent_id) : null;
      if (parent) parent.children.push(node);
      else roots.push(node);
    }

    // In-memory search + scope filter. A node is kept when it matches itself
    // OR has a descendant that matches, so the hierarchy stays intact.
    const search = query.search?.toLowerCase().trim();
    const matchesSearch = (n: any) =>
      !search ||
      n.code.toLowerCase().includes(search) ||
      n.title.toLowerCase().includes(search) ||
      (n.domain ?? '').toLowerCase().includes(search) ||
      (n.description ?? '').toLowerCase().includes(search);
    const matchesScope = (n: any) =>
      query.scope === 'in_scope'
        ? n.isInScope
        : query.scope === 'out_of_scope'
          ? !n.isInScope
          : true;
    const selfMatches = (n: any) => matchesSearch(n) && matchesScope(n);

    const filterNodes = (nodes: any[]): any[] => {
      const out: any[] = [];
      for (const n of nodes) {
        const keptChildren = filterNodes(n.children);
        if (selfMatches(n) || keptChildren.length > 0) {
          out.push({ ...n, children: keptChildren });
        }
      }
      return out;
    };

    const filteredRoots =
      search || query.scope ? filterNodes(roots) : roots;

    // Count every requirement in a group, including nested sub-requirements.
    const countNodes = (nodes: any[]): number =>
      nodes.reduce((sum, n) => sum + 1 + countNodes(n.children), 0);

    // Group top-level requirements by domain; sub-requirements follow their parent.
    const grouped = new Map<string, any[]>();
    for (const node of filteredRoots) {
      const domain = node.domain ?? 'General';
      if (!grouped.has(domain)) grouped.set(domain, []);
      grouped.get(domain)!.push(node);
    }

    return Array.from(grouped.entries()).map(([domain, reqs]) => ({
      domain,
      count: countNodes(reqs),
      requirements: reqs,
    }));
  }

  // ── Add requirement (custom frameworks only) ─────────────────

  async addRequirement(frameworkId: string, tenantId: string, dto: AddRequirementDto): Promise<any> {
    // SECURITY: only allow modifications to custom frameworks owned by this tenant
    const fw = await (this.prisma as any).framework.findFirst({
      where: {
        id: frameworkId,
        deleted_at: null,
        is_custom: true,
        tenant_id: tenantId,
      },
    });
    if (!fw) {
      throw new ForbiddenException(
        `Framework ${frameworkId} is read-only. Requirements can only be added to custom frameworks owned by your organisation.`,
      );
    }

    const exists = await (this.prisma as any).requirement.findFirst({
      where: { framework_id: frameworkId, code: dto.code },
    });
    if (exists) throw new ConflictException(`Requirement code "${dto.code}" already exists in this framework`);

    let parentId: string | null = null;
    if (dto.parentCode) {
      const parent = await (this.prisma as any).requirement.findFirst({
        where: { framework_id: frameworkId, code: dto.parentCode },
      });
      if (!parent) throw new BadRequestException(`Parent code "${dto.parentCode}" not found`);
      parentId = parent.id;
    }

    return (this.prisma as any).requirement.create({
      data: {
        framework_id: frameworkId,
        code: dto.code,
        title: dto.title,
        domain: dto.category,
        description: dto.description,
        parent_id: parentId,
        sort_order: dto.sortOrder ?? 0,
      },
    });
  }

  // ── Update requirement (custom frameworks only) ──────────────

  async updateRequirement(
    frameworkId: string,
    requirementId: string,
    tenantId: string,
    dto: UpdateRequirementDto,
  ): Promise<any> {
    // SECURITY: verify the framework is custom and owned by this tenant
    const fw = await (this.prisma as any).framework.findFirst({
      where: {
        id: frameworkId,
        deleted_at: null,
        is_custom: true,
        tenant_id: tenantId,
      },
    });
    if (!fw) {
      throw new ForbiddenException(
        `Framework ${frameworkId} is read-only. Only custom frameworks owned by your organisation can be modified.`,
      );
    }

    const req = await (this.prisma as any).requirement.findFirst({
      where: { id: requirementId, framework_id: frameworkId },
    });
    if (!req) throw new NotFoundException(`Requirement ${requirementId} not found`);

    // Prevent code collision with another requirement in the same framework
    if (dto.code && dto.code !== req.code) {
      const codeConflict = await (this.prisma as any).requirement.findFirst({
        where: { framework_id: frameworkId, code: dto.code, id: { not: requirementId } },
      });
      if (codeConflict) throw new ConflictException(`Requirement code "${dto.code}" already exists`);
    }

    // Re-parent (make a requirement a sub-requirement, or promote to top-level).
    // undefined → leave parent unchanged; empty/null → detach to top-level.
    let parentIdUpdate: string | null | undefined;
    if (dto.parentCode !== undefined) {
      if (dto.parentCode === null || dto.parentCode === '') {
        parentIdUpdate = null;
      } else {
        const parent = await (this.prisma as any).requirement.findFirst({
          where: { framework_id: frameworkId, code: dto.parentCode },
        });
        if (!parent) throw new BadRequestException(`Parent code "${dto.parentCode}" not found`);
        if (parent.id === requirementId) {
          throw new BadRequestException('A requirement cannot be its own parent');
        }
        const descendantIds = await this.collectDescendantIds(frameworkId, requirementId);
        if (descendantIds.has(parent.id)) {
          throw new BadRequestException(
            'Cannot move a requirement under one of its own sub-requirements',
          );
        }
        parentIdUpdate = parent.id;
      }
    }

    return (this.prisma as any).requirement.update({
      where: { id: requirementId },
      data: {
        ...(dto.title !== undefined && { title: dto.title }),
        ...(dto.category !== undefined && { domain: dto.category }),
        ...(dto.code !== undefined && { code: dto.code }),
        ...(dto.description !== undefined && { description: dto.description }),
        ...(parentIdUpdate !== undefined && { parent_id: parentIdUpdate }),
      },
    });
  }

  // ── Delete requirement (custom frameworks only) ──────────────

  async deleteRequirement(frameworkId: string, requirementId: string, tenantId: string): Promise<void> {
    // SECURITY: verify the framework is custom and owned by this tenant
    const fw = await (this.prisma as any).framework.findFirst({
      where: {
        id: frameworkId,
        deleted_at: null,
        is_custom: true,
        tenant_id: tenantId,
      },
    });
    if (!fw) {
      throw new ForbiddenException(
        `Framework ${frameworkId} is read-only. Only custom frameworks owned by your organisation can be modified.`,
      );
    }

    const req = await (this.prisma as any).requirement.findFirst({
      where: { id: requirementId, framework_id: frameworkId },
    });
    if (!req) throw new NotFoundException(`Requirement ${requirementId} not found`);

    // Delete the whole sub-tree: the requirement plus every nested
    // sub-requirement. Scopes and mappings go first to avoid FK violations.
    const descendantIds = await this.collectDescendantIds(frameworkId, requirementId);
    const idsToDelete = [requirementId, ...descendantIds];

    await (this.prisma as any).tenantRequirementScope.deleteMany({
      where: { requirement_id: { in: idsToDelete } },
    });
    await (this.prisma as any).requirementMapping.deleteMany({
      where: { requirement_id: { in: idsToDelete } },
    });
    await (this.prisma as any).requirement.deleteMany({
      where: { id: { in: idsToDelete } },
    });
  }

  // Collect all descendant requirement ids (children, grandchildren, …) for a
  // requirement within a framework. Used for cascade delete and cycle guards.
  private async collectDescendantIds(
    frameworkId: string,
    rootId: string,
  ): Promise<Set<string>> {
    const all = await (this.prisma as any).requirement.findMany({
      where: { framework_id: frameworkId },
      select: { id: true, parent_id: true },
    });

    const childrenByParent = new Map<string, string[]>();
    for (const r of all) {
      if (!r.parent_id) continue;
      if (!childrenByParent.has(r.parent_id)) childrenByParent.set(r.parent_id, []);
      childrenByParent.get(r.parent_id)!.push(r.id);
    }

    const result = new Set<string>();
    const stack = [rootId];
    while (stack.length) {
      const current = stack.pop()!;
      for (const childId of childrenByParent.get(current) ?? []) {
        if (!result.has(childId)) {
          result.add(childId);
          stack.push(childId);
        }
      }
    }
    return result;
  }

  // ── Toggle requirement scope ─────────────────────────────────

  async setRequirementScope(
    frameworkId: string,
    requirementId: string,
    tenantId: string,
    isInScope: boolean,
  ): Promise<any> {
    const req = await (this.prisma as any).requirement.findFirst({
      where: { id: requirementId, framework_id: frameworkId },
    });
    if (!req) throw new NotFoundException(`Requirement ${requirementId} not found`);

    return (this.prisma as any).tenantRequirementScope.upsert({
      where: { tenant_id_requirement_id: { tenant_id: tenantId, requirement_id: requirementId } },
      create: { tenant_id: tenantId, requirement_id: requirementId, is_in_scope: isInScope },
      update: { is_in_scope: isInScope },
    });
  }

  // ── Archive framework ────────────────────────────────────────

  async archiveFramework(frameworkId: string, tenantId: string): Promise<any> {
    const fw = await (this.prisma as any).framework.findFirst({
      where: {
        id: frameworkId,
        deleted_at: null,
        is_custom: true,
        tenant_id: tenantId,
      },
    });
    if (!fw) {
      throw new ForbiddenException(
        `Framework ${frameworkId} not found or cannot be archived. Only custom frameworks owned by your organisation can be archived.`,
      );
    }
    if (fw.archived_at) throw new ConflictException('Framework is already archived');

    const updated = await (this.prisma as any).framework.update({
      where: { id: frameworkId },
      data: {
        archived_at: new Date(),
        metadata: { ...(fw.metadata ?? {}), archivedBy: tenantId },
      },
    });

    this.logger.log(`Framework "${fw.name}" archived in tenant ${tenantId}`);
    return updated;
  }

  // ── Restore archived framework ───────────────────────────────

  async restoreFramework(frameworkId: string, tenantId: string): Promise<any> {
    const fw = await (this.prisma as any).framework.findFirst({
      where: {
        id: frameworkId,
        deleted_at: null,
        is_custom: true,
        tenant_id: tenantId,
      },
    });
    if (!fw) {
      throw new ForbiddenException(
        `Framework ${frameworkId} not found or cannot be restored.`,
      );
    }
    if (!fw.archived_at) throw new BadRequestException('Framework is not archived');

    const updated = await (this.prisma as any).framework.update({
      where: { id: frameworkId },
      data: { archived_at: null },
    });

    this.logger.log(`Framework "${fw.name}" restored in tenant ${tenantId}`);
    return updated;
  }

  // ── Duplicate framework ──────────────────────────────────────

  async duplicateFramework(
    frameworkId: string,
    tenantId: string,
    userId: string,
    newName?: string,
  ): Promise<any> {
    const fw = await (this.prisma as any).framework.findFirst({
      where: {
        id: frameworkId,
        deleted_at: null,
        OR: [{ tenant_id: tenantId }, { is_global: true }],
      },
      include: {
        requirements: { orderBy: [{ sort_order: 'asc' }, { code: 'asc' }] },
      },
    });
    if (!fw) throw new NotFoundException(`Framework ${frameworkId} not found`);

    const code = `CUSTOM-${tenantId.substring(0, 8).toUpperCase()}-${Date.now()}`;
    const name = newName ?? `${fw.name} (Copy)`;

    const newFw = await (this.prisma as any).framework.create({
      data: {
        code,
        name,
        short_name: `${(fw.short_name ?? fw.code ?? '').substring(0, 8)}-CP`,
        version: fw.version ?? '1.0',
        description: fw.description,
        category: fw.category ?? 'CUSTOM',
        is_custom: true,
        is_global: false,
        tenant_id: tenantId,
        imported_by_id: userId,
        metadata: { ...(fw.metadata ?? {}), duplicatedFrom: frameworkId },
      },
    });

    await (this.prisma as any).tenantFramework.create({
      data: { tenant_id: tenantId, framework_id: newFw.id, entities: ['Organization Wide'] },
    });

    // Duplicate requirements parents-first so each child can point at its
    // already-created parent. The source rows carry `parent_id` (not the
    // `parentCode` that topologicalSort expects), so order via a BFS over
    // parent_id to preserve the sub-requirement hierarchy in the copy.
    const sourceReqs = fw.requirements as any[];
    const presentIds = new Set(sourceReqs.map((r) => r.id));
    const childrenByParent = new Map<string | null, any[]>();
    for (const r of sourceReqs) {
      // Treat a parent that isn't part of the copy set as a root.
      const key = r.parent_id && presentIds.has(r.parent_id) ? r.parent_id : null;
      if (!childrenByParent.has(key)) childrenByParent.set(key, []);
      childrenByParent.get(key)!.push(r);
    }

    const oldIdToNewId = new Map<string, string>();
    const queue = [...(childrenByParent.get(null) ?? [])];
    while (queue.length) {
      const req = queue.shift()!;
      const newParentId =
        req.parent_id && presentIds.has(req.parent_id)
          ? (oldIdToNewId.get(req.parent_id) ?? null)
          : null;

      const newReq = await (this.prisma as any).requirement.create({
        data: {
          framework_id: newFw.id,
          code: req.code,
          title: req.title,
          description: req.description,
          guidance: req.guidance,
          domain: req.domain,
          parent_id: newParentId,
          sort_order: req.sort_order,
        },
      });
      oldIdToNewId.set(req.id, newReq.id);
      for (const child of childrenByParent.get(req.id) ?? []) queue.push(child);
    }

    this.logger.log(`Framework "${fw.name}" duplicated as "${name}" by ${userId} in tenant ${tenantId}`);
    return this.getFrameworkDetail(newFw.id, tenantId);
  }

  // ── Export requirements as CSV ───────────────────────────────

  async exportRequirementsCsv(frameworkId: string, tenantId: string): Promise<string> {
    await this.getFrameworkDetail(frameworkId, tenantId);

    const requirements = await (this.prisma as any).requirement.findMany({
      where: { framework_id: frameworkId },
      orderBy: [{ sort_order: 'asc' }, { code: 'asc' }],
      include: {
        parent: { select: { code: true } },
        requirement_mappings: {
          where: { tenant_id: tenantId },
          include: { control: { select: { code: true, title: true } } },
          take: 5,
        },
        tenant_scopes: { where: { tenant_id: tenantId } },
      },
    });

    const escape = (v: string | null | undefined) => {
      if (v == null) return '';
      const s = String(v);
      return s.includes(',') || s.includes('"') || s.includes('\n')
        ? `"${s.replace(/"/g, '""')}"`
        : s;
    };

    const header = 'Code,Title,Domain,Parent Code,Description,In Scope,Mapped Controls';
    const rows = requirements.map((r: any) => {
      const inScope = r.tenant_scopes?.[0]?.is_in_scope ?? true;
      const controls = (r.requirement_mappings ?? [])
        .map((m: any) => m.control?.code ?? '')
        .filter(Boolean)
        .join('; ');
      return [
        escape(r.code),
        escape(r.title),
        escape(r.domain),
        escape(r.parent?.code),
        escape(r.description),
        inScope ? 'Yes' : 'No',
        escape(controls),
      ].join(',');
    });

    return [header, ...rows].join('\n');
  }

  // ── Export compliance report as CSV ──────────────────────────

  async exportComplianceReport(frameworkId: string, tenantId: string): Promise<string> {
    const detail = await this.getFrameworkDetail(frameworkId, tenantId);

    const requirements = await (this.prisma as any).requirement.findMany({
      where: { framework_id: frameworkId },
      orderBy: [{ sort_order: 'asc' }, { code: 'asc' }],
      include: {
        parent: { select: { code: true } },
        requirement_mappings: {
          where: { tenant_id: tenantId },
          include: {
            control: { select: { code: true, title: true, status: true } },
          },
        },
        tenant_scopes: { where: { tenant_id: tenantId } },
      },
    });

    const escape = (v: string | null | undefined) => {
      if (v == null) return '';
      const s = String(v);
      return s.includes(',') || s.includes('"') || s.includes('\n')
        ? `"${s.replace(/"/g, '""')}"`
        : s;
    };

    const header = [
      'Framework',
      'Requirement Code',
      'Requirement Title',
      'Domain',
      'Parent Code',
      'In Scope',
      'Total Controls',
      'Active Controls',
      'Non-Active Controls',
      'Compliance Status',
      'Control Codes',
      'Control Statuses',
    ].join(',');

    const rows = requirements.map((r: any) => {
      const inScope = r.tenant_scopes?.[0]?.is_in_scope ?? true;
      const mappings: any[] = r.requirement_mappings ?? [];
      const totalControls = mappings.length;
      const activeControls = mappings.filter((m: any) => m.control?.status === 'ACTIVE').length;
      const nonActiveControls = totalControls - activeControls;
      const complianceStatus =
        totalControls === 0
          ? 'No Controls'
          : activeControls === totalControls
            ? 'Compliant'
            : activeControls > 0
              ? 'Partially Compliant'
              : 'Non-Compliant';
      const controlCodes = mappings
        .map((m: any) => m.control?.code ?? '')
        .filter(Boolean)
        .join('; ');
      const controlStatuses = mappings
        .map((m: any) => m.control?.status ?? '')
        .filter(Boolean)
        .join('; ');
      return [
        escape((detail as any).name),
        escape(r.code),
        escape(r.title),
        escape(r.domain),
        escape(r.parent?.code),
        inScope ? 'Yes' : 'No',
        totalControls,
        activeControls,
        nonActiveControls,
        complianceStatus,
        escape(controlCodes),
        escape(controlStatuses),
      ].join(',');
    });

    return [header, ...rows].join('\n');
  }

  // ── Audit logs ───────────────────────────────────────────────

  async getAudits(frameworkId: string, tenantId: string): Promise<any[]> {
    return (this.prisma as any).frameworkAudit.findMany({
      where: { framework_id: frameworkId, tenant_id: tenantId },
      orderBy: { audit_date: 'desc' },
    });
  }

  async addAudit(frameworkId: string, tenantId: string, dto: AddAuditDto, userId?: string): Promise<any> {
    await this.getFrameworkDetail(frameworkId, tenantId);

    const audit = await (this.prisma as any).frameworkAudit.create({
      data: {
        tenant_id: tenantId,
        framework_id: frameworkId,
        name: dto.name,
        audit_type: dto.auditType,
        audit_date: new Date(dto.auditDate),
        observation_start: dto.observationStart ? new Date(dto.observationStart) : null,
        observation_end: dto.observationEnd ? new Date(dto.observationEnd) : null,
        entities: dto.entities ?? ['Organization Wide'],
        created_by_id: userId ?? null,
      },
    });

    const auditDate = new Date(dto.auditDate);
    if (auditDate > new Date()) {
      const tf = await (this.prisma as any).tenantFramework.findUnique({
        where: { tenant_id_framework_id: { tenant_id: tenantId, framework_id: frameworkId } },
      });
      if (tf && (!tf.next_audit_date || auditDate < tf.next_audit_date)) {
        await (this.prisma as any).tenantFramework.update({
          where: { id: tf.id },
          data: { next_audit_date: auditDate },
        });
      }
    }

    return audit;
  }

  // ── Manage entities ──────────────────────────────────────────

  async manageEntities(frameworkId: string, tenantId: string, dto: ManageEntitiesDto): Promise<any> {
    const tf = await (this.prisma as any).tenantFramework.findUnique({
      where: { tenant_id_framework_id: { tenant_id: tenantId, framework_id: frameworkId } },
    });
    if (!tf) throw new NotFoundException('Framework not adopted by this tenant');

    return (this.prisma as any).tenantFramework.update({
      where: { id: tf.id },
      data: { entities: dto.entities },
    });
  }

  // ── Legacy findAll ───────────────────────────────────────────

  async findAll(tenantId: string, query: PaginationQueryDto): Promise<PaginatedResponseDto<any>> {
    const { skip, limit = 20, orderBy } = query;

    const where: any = {
      deleted_at: null,
      OR: [{ tenant_id: tenantId }, { tenant_id: null, is_global: true }],
    };

    const [data, total] = await Promise.all([
      (this.prisma as any).framework.findMany({
        where,
        skip,
        take: limit,
        orderBy,
        include: {
          _count: { select: { requirements: true } },
          tenantFrameworks: {
            where: { tenant_id: tenantId },
            select: { adopted_at: true, is_active: true },
          },
        },
      }),
      (this.prisma as any).framework.count({ where }),
    ]);

    return PaginatedResponseDto.of(data, total, query);
  }

  async findOne(id: string): Promise<any> {
    const framework = await (this.prisma as any).framework.findUnique({
      where: { id },
      include: { _count: { select: { requirements: true } } },
    });
    if (!framework) throw new NotFoundException(`Framework ${id} not found`);
    return framework;
  }

  async getRequirements(id: string, query: PaginationQueryDto): Promise<PaginatedResponseDto<any>> {
    await this.findOne(id);

    const { skip, limit = 100 } = query;

    const [data, total] = await Promise.all([
      (this.prisma as any).requirement.findMany({
        where: { framework_id: id, parent_id: null },
        skip,
        take: limit,
        orderBy: [{ sort_order: 'asc' }, { code: 'asc' }],
        include: {
          children: {
            orderBy: { code: 'asc' },
            include: { children: { orderBy: { code: 'asc' } } },
          },
          _count: { select: { requirement_mappings: true } },
        },
      }),
      (this.prisma as any).requirement.count({
        where: { framework_id: id, parent_id: null },
      }),
    ]);

    return PaginatedResponseDto.of(data, total, query);
  }

  async importFramework(
    dto: ImportFrameworkDto,
    tenantId: string | null,
    importedById: string,
  ): Promise<any> {
    // Validate duplicate codes within the payload before any DB writes
    const seenCodes = new Set<string>();
    for (const req of dto.requirements) {
      if (seenCodes.has(req.code)) {
        throw new BadRequestException(
          `Duplicate requirement code "${req.code}" in import payload`,
        );
      }
      seenCodes.add(req.code);
    }

    // Validate parent codes reference existing codes in the same payload
    for (const req of dto.requirements) {
      if (req.parentCode && !seenCodes.has(req.parentCode)) {
        throw new BadRequestException(
          `Requirement "${req.code}" references unknown parent code "${req.parentCode}"`,
        );
      }
    }

    const existing = await (this.prisma as any).framework.findFirst({
      where: {
        short_name: dto.shortName,
        version: dto.version,
        ...(tenantId
          ? { OR: [{ tenant_id: tenantId }, { is_global: true }] }
          : { is_global: true }),
      },
    });

    if (existing) {
      throw new ConflictException(
        `Framework "${dto.shortName}" v${dto.version} already exists`,
      );
    }

    const derivedCode =
      (dto as any).code ??
      `${dto.shortName.toUpperCase().replace(/\s+/g, '-')}-${dto.version}`;

    const framework = await (this.prisma as any).framework.create({
      data: {
        code: derivedCode,
        name: dto.name,
        short_name: dto.shortName,
        version: dto.version,
        description: dto.description,
        reference_url: dto.referenceUrl,
        category: (dto as any).category ?? 'CUSTOM',
        tenant_id: tenantId,
        is_global: !tenantId,
        imported_by_id: importedById,
      },
    });

    // Proper topological sort that handles arbitrary nesting depth
    const sorted = this.topologicalSort(dto.requirements);
    const codeToId = new Map<string, string>();

    for (const req of sorted) {
      const parentId = req.parentCode ? (codeToId.get(req.parentCode) ?? null) : null;
      const created = await (this.prisma as any).requirement.create({
        data: {
          framework_id: framework.id,
          code: req.code,
          title: req.title,
          description: req.description,
          guidance: req.guidance,
          domain: (req as any).domain ?? req.parentCode ?? dto.shortName,
          parent_id: parentId,
        },
      });
      codeToId.set(req.code, created.id);
    }

    this.logger.log(
      `Framework "${framework.name}" imported with ${dto.requirements.length} requirements by ${importedById}`,
    );

    return this.findOne(framework.id);
  }

  // ── Private helpers ──────────────────────────────────────────

  /**
   * Proper topological sort using Kahn's algorithm to handle arbitrary
   * nesting depth. The previous two-pass sort broke for A→B→C hierarchies
   * because grandchildren might be processed before their parent was inserted.
   */
  private topologicalSort<T extends { code: string; parentCode?: string | null }>(
    requirements: T[],
  ): T[] {
    const byCode = new Map<string, T>(requirements.map((r) => [r.code, r]));
    const children = new Map<string, string[]>(); // parent → children codes
    const inDegree = new Map<string, number>();

    for (const r of requirements) {
      inDegree.set(r.code, 0);
      children.set(r.code, []);
    }

    for (const r of requirements) {
      if (r.parentCode && byCode.has(r.parentCode)) {
        children.get(r.parentCode)!.push(r.code);
        inDegree.set(r.code, (inDegree.get(r.code) ?? 0) + 1);
      }
    }

    // Start with roots (no parent, or parent not in payload)
    const queue: string[] = [];
    for (const [code, deg] of inDegree.entries()) {
      if (deg === 0) queue.push(code);
    }

    const sorted: T[] = [];
    while (queue.length > 0) {
      const code = queue.shift()!;
      const item = byCode.get(code);
      if (item) sorted.push(item);
      for (const child of children.get(code) ?? []) {
        const deg = (inDegree.get(child) ?? 0) - 1;
        inDegree.set(child, deg);
        if (deg === 0) queue.push(child);
      }
    }

    // Any requirements not reached (cycles) are appended at the end
    if (sorted.length < requirements.length) {
      const sortedCodes = new Set(sorted.map((r) => r.code));
      for (const r of requirements) {
        if (!sortedCodes.has(r.code)) sorted.push(r);
      }
    }

    return sorted;
  }
}
