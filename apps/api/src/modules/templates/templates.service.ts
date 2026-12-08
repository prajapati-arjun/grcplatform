/**
 * TemplatesService — tenant-scoped CRUD for the Administration →
 * Templates surface.
 *
 * Templates are the reusable starter blocks GRC teams clone instead
 * of hand-writing every policy / evidence request / RFI / vendor
 * questionnaire from scratch. The model is deliberately category-
 * agnostic: `content` is a JSON column that stores whatever the
 * category needs (markdown body, structured questionnaire JSON,
 * email template with variables, etc.).
 *
 * Validation:
 *   - `category` is checked against TEMPLATE_CATEGORIES at the
 *     service layer so an admin can't save a row with a typo'd
 *     category that the frontend then can't filter to.
 *   - `tenant_id` is enforced by both the WHERE clause and Postgres
 *     RLS (FORCE ROW LEVEL SECURITY policy created in the
 *     20260425090000_add_workflows_templates migration).
 */

import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { CreateTemplateDto } from './dto/create-template.dto';
import { UpdateTemplateDto } from './dto/update-template.dto';
import {
  CloneToAuditRequestDto,
  CloneToEvidenceRequestDto,
  CloneToPolicyDto,
  CloneToVendorQuestionnaireDto,
  TemplateVendorQuestion,
} from './dto/clone-template.dto';
import {
  isValidTemplateCategory,
  TEMPLATE_CATEGORIES,
} from './template-categories';

export interface TemplateSummary {
  id: string;
  tenantId: string;
  name: string;
  category: string;
  description: string | null;
  content: Record<string, unknown>;
  variables: string[];
  tags: string[];
  isActive: boolean;
  usageCount: number;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

@Injectable()
export class TemplatesService {
  private readonly logger = new Logger(TemplatesService.name);

  constructor(private readonly prisma: PrismaService) {}

  // ── Catalogue ────────────────────────────────────────────────────

  getCategories() {
    return TEMPLATE_CATEGORIES;
  }

  // ── CRUD ─────────────────────────────────────────────────────────

  async findAll(
    tenantId: string,
    opts: {
      page?: number;
      limit?: number;
      search?: string;
      category?: string;
      isActive?: boolean;
    } = {},
  ) {
    const page = Math.max(1, opts.page ?? 1);
    const limit = Math.min(100, Math.max(1, opts.limit ?? 20));

    const where: Prisma.TemplateWhereInput = {
      tenantId,
      deletedAt: null,
      ...(opts.category ? { category: opts.category } : {}),
      ...(opts.isActive !== undefined ? { isActive: opts.isActive } : {}),
      ...(opts.search
        ? {
            OR: [
              { name: { contains: opts.search, mode: 'insensitive' } },
              { description: { contains: opts.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.template.findMany({
        where,
        orderBy: [{ updatedAt: 'desc' }, { name: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.template.count({ where }),
    ]);

    return {
      data: rows.map(this.toSummary),
      meta: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  async findOne(tenantId: string, id: string): Promise<TemplateSummary> {
    const row = await this.prisma.template.findFirst({
      where: { id, tenantId, deletedAt: null },
    });
    if (!row) throw new NotFoundException(`Template ${id} not found`);
    return this.toSummary(row);
  }

  async create(
    tenantId: string,
    dto: CreateTemplateDto,
    userId?: string,
  ): Promise<TemplateSummary> {
    if (!isValidTemplateCategory(dto.category)) {
      throw new BadRequestException(
        `Unknown category "${dto.category}". See GET /templates/categories.`,
      );
    }

    const row = await this.prisma.template.create({
      data: {
        tenantId,
        name: dto.name,
        category: dto.category,
        description: dto.description ?? null,
        content: dto.content as unknown as Prisma.InputJsonValue,
        variables: (dto.variables ?? []) as unknown as Prisma.InputJsonValue,
        tags: (dto.tags ?? []) as unknown as Prisma.InputJsonValue,
        isActive: dto.isActive ?? true,
        createdBy: userId ?? null,
      },
    });

    this.logger.log(
      `Template created: tenant=${tenantId} id=${row.id} category=${row.category}`,
    );
    return this.toSummary(row);
  }

  async update(
    tenantId: string,
    id: string,
    dto: UpdateTemplateDto,
  ): Promise<TemplateSummary> {
    if (dto.category !== undefined && !isValidTemplateCategory(dto.category)) {
      throw new BadRequestException(
        `Unknown category "${dto.category}". See GET /templates/categories.`,
      );
    }

    const existing = await this.prisma.template.findFirst({
      where: { id, tenantId, deletedAt: null },
      select: { id: true },
    });
    if (!existing) throw new NotFoundException(`Template ${id} not found`);

    const data: Prisma.TemplateUpdateInput = {};
    if (dto.name !== undefined) data.name = dto.name;
    if (dto.category !== undefined) data.category = dto.category;
    if (dto.description !== undefined) data.description = dto.description;
    if (dto.content !== undefined)
      data.content = dto.content as unknown as Prisma.InputJsonValue;
    if (dto.variables !== undefined)
      data.variables = (dto.variables ?? []) as unknown as Prisma.InputJsonValue;
    if (dto.tags !== undefined)
      data.tags = (dto.tags ?? []) as unknown as Prisma.InputJsonValue;
    if (dto.isActive !== undefined) data.isActive = dto.isActive;

    const row = await this.prisma.template.update({ where: { id }, data });
    return this.toSummary(row);
  }

  async remove(tenantId: string, id: string): Promise<void> {
    const existing = await this.prisma.template.findFirst({
      where: { id, tenantId, deletedAt: null },
      select: { id: true },
    });
    if (!existing) throw new NotFoundException(`Template ${id} not found`);
    await this.prisma.template.update({
      where: { id },
      data: { deletedAt: new Date(), isActive: false },
    });
    this.logger.log(`Template soft-deleted: tenant=${tenantId} id=${id}`);
  }

  /**
   * Increment the `usage_count` column. Called by the workflow runner
   * + the policy-clone surface so we can show "popular templates" in
   * a future iteration.
   */
  async recordUsage(tenantId: string, id: string): Promise<void> {
    await this.prisma.template.updateMany({
      where: { id, tenantId, deletedAt: null },
      data: { usageCount: { increment: 1 } },
    });
  }

  // ── Clone-into-X (LAUNCH_CHECKLIST A14) ─────────────────────────────
  //
  // Each method spawns a NEW row in the target table seeded with the
  // template's content and metadata. The template itself is read-only —
  // we never mutate it, only bump its usage_count. All operations run
  // inside a single $transaction so a partial failure (e.g. usage_count
  // bump succeeds but the target insert fails) can't leave the system
  // in a confused state.

  /**
   * Clone a template into a Policy (which IS a Template with
   * category='policy'). Effectively a duplicate-with-rename.
   */
  async cloneToPolicy(
    tenantId: string,
    sourceId: string,
    dto: CloneToPolicyDto,
    userId?: string,
  ): Promise<TemplateSummary> {
    const source = await this.loadSource(tenantId, sourceId);

    const [policy] = await this.prisma.$transaction([
      this.prisma.template.create({
        data: {
          tenantId,
          name: dto.name ?? `${source.name} (copy)`,
          category: 'policy',
          description: source.description,
          content: source.content as Prisma.InputJsonValue,
          variables: source.variables as Prisma.InputJsonValue,
          tags: source.tags as Prisma.InputJsonValue,
          isActive: true,
          createdBy: userId ?? null,
        },
      }),
      this.prisma.template.update({
        where: { id: source.id },
        data: { usageCount: { increment: 1 } },
      }),
    ]);

    this.logger.log(
      `Template cloned to policy: tenant=${tenantId} source=${sourceId} policy=${policy.id}`,
    );
    return this.toSummary(policy);
  }

  /**
   * Clone a template into an EvidenceRequest. The caller supplies the
   * assignee + due date because those are situational; everything else
   * comes from the template.
   */
  async cloneToEvidenceRequest(
    tenantId: string,
    sourceId: string,
    dto: CloneToEvidenceRequestDto,
    userId: string,
  ): Promise<{ id: string; title: string; status: string }> {
    const source = await this.loadSource(tenantId, sourceId);

    const [created] = await this.prisma.$transaction([
      this.prisma.evidenceRequest.create({
        data: {
          tenant_id: tenantId,
          title: source.name,
          description: source.description ?? this.contentDescription(source.content),
          requested_by_id: userId,
          assignee_id: dto.assigneeId,
          control_id: dto.controlId ?? null,
          audit_request_id: dto.auditRequestId ?? null,
          due_date: new Date(dto.dueDate),
          // status defaults to OPEN via the Prisma model
        },
      }),
      this.prisma.template.update({
        where: { id: source.id },
        data: { usageCount: { increment: 1 } },
      }),
    ]);

    this.logger.log(
      `Template cloned to evidence_request: tenant=${tenantId} source=${sourceId} request=${created.id}`,
    );
    return { id: created.id, title: created.title, status: String(created.status) };
  }

  /**
   * Clone a template into an AuditRequest.
   */
  async cloneToAuditRequest(
    tenantId: string,
    sourceId: string,
    dto: CloneToAuditRequestDto,
    userId: string,
  ): Promise<{ id: string; title: string; status: string }> {
    const source = await this.loadSource(tenantId, sourceId);

    // Verify the audit belongs to the same tenant — without this, a
    // caller with a valid audit_id from another tenant could insert
    // here, and our @@index on (tenant_id, audit_id) wouldn't catch it
    // until query time. Belt-and-braces: re-check tenant scope.
    const audit = await this.prisma.audit.findFirst({
      where: { id: dto.auditId, tenant_id: tenantId },
      select: { id: true },
    });
    if (!audit) {
      throw new NotFoundException(`Audit ${dto.auditId} not found`);
    }

    const [created] = await this.prisma.$transaction([
      this.prisma.auditRequest.create({
        data: {
          tenant_id: tenantId,
          audit_id: dto.auditId,
          title: source.name,
          description: source.description ?? this.contentDescription(source.content),
          assignee_id: dto.assigneeId,
          control_id: dto.controlId ?? null,
          due_date: dto.dueDate ? new Date(dto.dueDate) : null,
          status: 'OPEN',
          priority: (dto.priority ?? 'MEDIUM') as 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW',
        },
      }),
      this.prisma.template.update({
        where: { id: source.id },
        data: { usageCount: { increment: 1 } },
      }),
    ]);

    this.logger.log(
      `Template cloned to audit_request: tenant=${tenantId} source=${sourceId} request=${created.id}`,
    );
    return { id: created.id, title: created.title, status: String(created.status) };
  }

  /**
   * Clone a template into a VendorQuestionnaire. If the template content
   * carries a `questions` array (see TemplateVendorQuestion shape) we
   * also create the matching `vendor_questions` rows.
   */
  async cloneToVendorQuestionnaire(
    tenantId: string,
    sourceId: string,
    dto: CloneToVendorQuestionnaireDto,
    userId: string,
  ): Promise<{ id: string; templateName: string; questionCount: number }> {
    const source = await this.loadSource(tenantId, sourceId);

    const vendor = await this.prisma.vendor.findFirst({
      where: { id: dto.vendorId, tenant_id: tenantId },
      select: { id: true },
    });
    if (!vendor) {
      throw new NotFoundException(`Vendor ${dto.vendorId} not found`);
    }

    const questions = this.extractTemplateQuestions(source.content);

    const result = await this.prisma.$transaction(async (tx) => {
      const questionnaire = await tx.vendorQuestionnaire.create({
        data: {
          tenant_id: tenantId,
          vendor_id: dto.vendorId,
          template_name: source.name,
          status: 'DRAFT',
          due_date: dto.dueDate ? new Date(dto.dueDate) : null,
          created_by: userId,
        },
      });

      if (questions.length > 0) {
        await tx.vendorQuestion.createMany({
          data: questions.map((q, idx) => ({
            tenant_id: tenantId,
            questionnaire_id: questionnaire.id,
            category: q.category,
            question_text: q.questionText,
            question_type: q.questionType,
            required: q.required ?? false,
            sort_order: q.sortOrder ?? idx,
            options: (q.options ?? null) as Prisma.InputJsonValue,
          })),
        });
      }

      await tx.template.update({
        where: { id: source.id },
        data: { usageCount: { increment: 1 } },
      });

      return questionnaire;
    });

    this.logger.log(
      `Template cloned to vendor_questionnaire: tenant=${tenantId} source=${sourceId} ` +
        `questionnaire=${result.id} questions=${questions.length}`,
    );
    return {
      id: result.id,
      templateName: result.template_name,
      questionCount: questions.length,
    };
  }

  /**
   * Shared loader for clone-into-X. Tenant-scoped + active + not-soft-deleted.
   */
  private async loadSource(tenantId: string, sourceId: string) {
    const row = await this.prisma.template.findFirst({
      where: { id: sourceId, tenantId, deletedAt: null, isActive: true },
    });
    if (!row) {
      throw new NotFoundException(
        `Template ${sourceId} not found or is inactive`,
      );
    }
    return row;
  }

  /**
   * If the template has no description column set, fall back to whatever
   * narrative-ish text the content blob carries. Templates authored from
   * markdown / rich-text editors typically stash the body under
   * `content.body` or `content.markdown`.
   */
  private contentDescription(content: unknown): string | null {
    if (!content || typeof content !== 'object' || Array.isArray(content)) {
      return null;
    }
    const c = content as Record<string, unknown>;
    for (const k of ['description', 'body', 'markdown', 'text', 'summary']) {
      const v = c[k];
      if (typeof v === 'string' && v.trim().length > 0) {
        // Truncate so we don't push a 20-page policy body into an
        // EvidenceRequest.description column.
        return v.length > 2000 ? `${v.slice(0, 2000)}…` : v;
      }
    }
    return null;
  }

  /**
   * Pulls the `questions` array out of template.content for vendor
   * questionnaire cloning. Silently drops malformed entries — the
   * questionnaire still creates, just with fewer questions than the
   * template author may have intended.
   */
  private extractTemplateQuestions(content: unknown): TemplateVendorQuestion[] {
    if (!content || typeof content !== 'object' || Array.isArray(content)) {
      return [];
    }
    const c = content as Record<string, unknown>;
    if (!Array.isArray(c.questions)) {
      return [];
    }
    const ALLOWED_TYPES = ['TEXT', 'YES_NO', 'RATING', 'MULTI_CHOICE', 'FILE_UPLOAD'] as const;
    return (c.questions as unknown[]).flatMap((raw): TemplateVendorQuestion[] => {
      if (!raw || typeof raw !== 'object') return [];
      const q = raw as Record<string, unknown>;
      const text = typeof q.questionText === 'string' ? q.questionText : null;
      const category = typeof q.category === 'string' ? q.category : 'General';
      const type = ALLOWED_TYPES.includes(q.questionType as (typeof ALLOWED_TYPES)[number])
        ? (q.questionType as TemplateVendorQuestion['questionType'])
        : null;
      if (!text || !type) return [];
      return [
        {
          category,
          questionText: text,
          questionType: type,
          required: q.required === true,
          sortOrder: typeof q.sortOrder === 'number' ? q.sortOrder : undefined,
          options: q.options,
        },
      ];
    });
  }

  // ── Helpers ──────────────────────────────────────────────────────

  private toSummary = (row: {
    id: string;
    tenantId: string;
    name: string;
    category: string;
    description: string | null;
    content: unknown;
    variables: unknown;
    tags: unknown;
    isActive: boolean;
    usageCount: number;
    createdBy: string | null;
    createdAt: Date;
    updatedAt: Date;
  }): TemplateSummary => ({
    id: row.id,
    tenantId: row.tenantId,
    name: row.name,
    category: row.category,
    description: row.description,
    content:
      row.content && typeof row.content === 'object' && !Array.isArray(row.content)
        ? (row.content as Record<string, unknown>)
        : {},
    variables: Array.isArray(row.variables)
      ? (row.variables as unknown[]).filter(
          (v): v is string => typeof v === 'string',
        )
      : [],
    tags: Array.isArray(row.tags)
      ? (row.tags as unknown[]).filter(
          (v): v is string => typeof v === 'string',
        )
      : [],
    isActive: row.isActive,
    usageCount: row.usageCount,
    createdBy: row.createdBy,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  });
}
