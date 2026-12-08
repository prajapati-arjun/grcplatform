import { Injectable, Logger, NotFoundException, BadRequestException } from '@nestjs/common';
import dayjs from 'dayjs';
import { PrismaService } from '../../database/prisma.service';
import { PaginationQueryDto, PaginatedResponseDto } from '../../common/dto/pagination.dto';
import { CreateAssessmentDto } from './dto/create-assessment.dto';
import { ComplianceQueryDto, GapAnalysisQueryDto } from './dto/compliance-query.dto';
import {
  FrameworkPosture,
  CompliancePostureResponse,
  FrameworkDetailResponse,
  DomainGroup,
  RequirementCompliance,
  MappedControlHealth,
  GapRecommendation,
  GapAnalysisItem,
  GapAnalysisResponse,
  AssessmentComparison,
  ComplianceTrendResponse,
  ComplianceTrendPoint,
} from './interfaces/compliance-posture.interface';

const STALE_EVIDENCE_DAYS = 90;

// Shared framework WHERE: only non-deleted frameworks adopted by this tenant
// (either global or tenant-owned) to avoid cross-tenant data leakage.
const tenantFrameworkWhere = (tenantId: string) => ({
  deleted_at: null,
  OR: [
    // Global frameworks the tenant has adopted and not disabled
    {
      is_global: true,
      tenantFrameworks: { some: { tenant_id: tenantId, is_active: true } },
    },
    // Custom frameworks owned by the tenant, unless explicitly disabled.
    // `NOT some is_active:false` keeps legacy custom frameworks that have no
    // tenant_frameworks row while still excluding ones the tenant turned off.
    {
      is_global: false,
      tenant_id: tenantId,
      NOT: { tenantFrameworks: { some: { tenant_id: tenantId, is_active: false } } },
    },
  ],
});

@Injectable()
export class ComplianceService {
  private readonly logger = new Logger(ComplianceService.name);

  constructor(private readonly prisma: PrismaService) {}

  // ----------------------------------------------------------------
  // COMPLIANCE METRICS — dashboard aggregate
  // ----------------------------------------------------------------
  async getComplianceMetrics(tenantId: string): Promise<any> {
    const frameworks = await (this.prisma as any).framework.findMany({
      where: tenantFrameworkWhere(tenantId),
      include: {
        requirements: {
          include: {
            requirement_mappings: {
              where: { tenant_id: tenantId },
              include: {
                control: {
                  select: { id: true, status: true, deleted_at: true },
                },
              },
            },
          },
        },
      },
    });

    let totalFrameworks = 0;
    let totalRequirements = 0;
    let compliantRequirements = 0;
    let partialRequirements = 0;
    let nonCompliantRequirements = 0;
    let notAssessedRequirements = 0;

    for (const fw of frameworks) {
      totalFrameworks++;
      for (const req of fw.requirements ?? []) {
        totalRequirements++;
        const status = this.evaluateRequirementCompliance(req.requirement_mappings);
        if (status === 'COMPLIANT') compliantRequirements++;
        else if (status === 'PARTIAL') partialRequirements++;
        else if (status === 'NOT_ASSESSED') notAssessedRequirements++;
        else nonCompliantRequirements++;
      }
    }

    // Upcoming reviews: assessments due in next 30 days (last assessment was ≥ 90 days ago)
    const thirtyDaysAgo = dayjs().subtract(30, 'days').toDate();
    const ninetyDaysAgo = dayjs().subtract(90, 'days').toDate();

    const recentAssessmentCount = await (this.prisma as any).complianceAssessment.count({
      where: { tenant_id: tenantId, assessed_at: { gte: thirtyDaysAgo } },
    });

    const staleAssessmentCount = await (this.prisma as any).complianceAssessment.count({
      where: { tenant_id: tenantId, assessed_at: { lt: ninetyDaysAgo } },
    });

    // Missing evidence: requirements mapped to controls with no evidence links
    const allControlIds: string[] = [];
    for (const fw of frameworks) {
      for (const req of fw.requirements ?? []) {
        for (const m of req.requirement_mappings ?? []) {
          if (m.control?.id) allControlIds.push(m.control.id);
        }
      }
    }
    const uniqueControlIds = [...new Set(allControlIds)];

    const controlsWithEvidence = await (this.prisma as any).evidenceLink.groupBy({
      by: ['entity_id'],
      where: {
        tenant_id: tenantId,
        entity_type: 'CONTROL',
        entity_id: { in: uniqueControlIds },
        evidence_item: { deleted_at: null },
      },
      _count: { entity_id: true },
    });
    const controlsWithEvidenceIds = new Set(controlsWithEvidence.map((l: any) => l.entity_id));
    const controlsMissingEvidence = uniqueControlIds.filter((id) => !controlsWithEvidenceIds.has(id)).length;

    const overallCompliancePercentage =
      totalRequirements > 0
        ? Math.round((compliantRequirements / totalRequirements) * 10000) / 100
        : 0;

    return {
      totalFrameworks,
      totalRequirements,
      compliantRequirements,
      partialRequirements,
      nonCompliantRequirements,
      notAssessedRequirements,
      overallCompliancePercentage,
      openGaps: nonCompliantRequirements + partialRequirements,
      missingEvidenceControls: controlsMissingEvidence,
      recentAssessments: recentAssessmentCount,
      staleAssessments: staleAssessmentCount,
      generatedAt: new Date().toISOString(),
    };
  }

  // ----------------------------------------------------------------
  // GET COMPLIANCE POSTURE — overall % for each framework
  // ----------------------------------------------------------------
  async getCompliancePosture(tenantId: string): Promise<CompliancePostureResponse> {
    const frameworks = await (this.prisma as any).framework.findMany({
      where: tenantFrameworkWhere(tenantId),
      include: {
        requirements: {
          include: {
            requirement_mappings: {
              where: { tenant_id: tenantId },
              include: {
                control: {
                  select: {
                    id: true,
                    status: true,
                    deleted_at: true,
                    tests: {
                      orderBy: { tested_at: 'desc' },
                      take: 1,
                      select: { status: true, tested_at: true },
                    },
                  },
                },
              },
            },
          },
        },
        compliance_assessments: {
          where: { tenant_id: tenantId },
          orderBy: { assessed_at: 'desc' },
          take: 1,
          select: { assessed_at: true },
        },
      },
    });

    const postureList: FrameworkPosture[] = frameworks.map((fw: any) => {
      let compliant = 0;
      let partial = 0;
      let nonCompliant = 0;
      const totalRequirements = fw.requirements?.length ?? 0;

      for (const req of fw.requirements ?? []) {
        const status = this.evaluateRequirementCompliance(req.requirement_mappings);
        if (status === 'COMPLIANT') compliant++;
        else if (status === 'PARTIAL') partial++;
        else nonCompliant++;
      }

      const compliancePercentage =
        totalRequirements > 0
          ? Math.round((compliant / totalRequirements) * 10000) / 100
          : 0;

      const lastAssessment = fw.compliance_assessments?.[0];

      return {
        frameworkId: fw.id,
        frameworkName: fw.name,
        frameworkCode: fw.code,
        totalRequirements,
        compliantRequirements: compliant,
        partialRequirements: partial,
        nonCompliantRequirements: nonCompliant,
        compliancePercentage,
        lastAssessedAt: lastAssessment?.assessed_at?.toISOString() ?? null,
      };
    });

    const overallCompliancePercentage =
      postureList.length > 0
        ? Math.round(
            (postureList.reduce((acc, f) => acc + f.compliancePercentage, 0) /
              postureList.length) *
              100,
          ) / 100
        : 0;

    return {
      frameworks: postureList,
      overallCompliancePercentage,
      generatedAt: new Date().toISOString(),
    };
  }

  // ----------------------------------------------------------------
  // GET FRAMEWORK DETAIL — deep view for one framework
  // ----------------------------------------------------------------
  async getFrameworkDetail(
    tenantId: string,
    frameworkId: string,
  ): Promise<FrameworkDetailResponse> {
    const framework = await (this.prisma as any).framework.findFirst({
      where: { id: frameworkId, deleted_at: null },
      include: {
        requirements: {
          orderBy: { sort_order: 'asc' },
          include: {
            requirement_mappings: {
              where: { tenant_id: tenantId },
              include: {
                control: {
                  select: {
                    id: true,
                    code: true,
                    title: true,
                    status: true,
                    deleted_at: true,
                    tests: {
                      orderBy: { tested_at: 'desc' },
                      take: 1,
                      select: { status: true, tested_at: true },
                    },
                  },
                },
              },
            },
          },
        },
      },
    });

    if (!framework) {
      throw new NotFoundException(`Framework ${frameworkId} not found`);
    }

    const controlIds = this.extractControlIds(framework.requirements);
    const evidenceLinks = await this.getEvidenceLinksByControls(tenantId, controlIds);

    const domainMap = new Map<string, RequirementCompliance[]>();

    for (const req of framework.requirements ?? []) {
      const mappedControls: MappedControlHealth[] = (req.requirement_mappings ?? []).map(
        (m: any) => ({
          controlId: m.control?.id,
          controlCode: m.control?.code,
          controlTitle: m.control?.title,
          controlStatus: m.control?.status,
          lastTestResult: m.control?.tests?.[0]?.status ?? null,
          lastTestedAt: m.control?.tests?.[0]?.tested_at?.toISOString() ?? null,
          mappingStrength: m.mapping_strength,
        }),
      );

      const evidenceCount = mappedControls.reduce(
        (acc, mc) => acc + (evidenceLinks.get(mc.controlId) ?? 0),
        0,
      );

      const complianceStatus = this.evaluateRequirementCompliance(req.requirement_mappings);

      const reqCompliance: RequirementCompliance = {
        requirementId: req.id,
        requirementCode: req.code,
        requirementTitle: req.title,
        domain: req.domain,
        mappedControls,
        evidenceCount,
        complianceStatus,
      };

      const domain = req.domain ?? 'General';
      if (!domainMap.has(domain)) {
        domainMap.set(domain, []);
      }
      domainMap.get(domain)!.push(reqCompliance);
    }

    const domains: DomainGroup[] = Array.from(domainMap.entries()).map(
      ([domain, requirements]) => ({
        domain,
        requirements,
        compliant: requirements.filter((r) => r.complianceStatus === 'COMPLIANT').length,
        total: requirements.length,
      }),
    );

    const unmappedRequirements = (framework.requirements ?? []).filter(
      (r: any) => !r.requirement_mappings?.length,
    );
    const failingControls = (framework.requirements ?? []).filter((r: any) =>
      r.requirement_mappings?.some(
        (m: any) =>
          m.control?.status === 'ACTIVE' && m.control?.tests?.[0]?.status === 'FAILED',
      ),
    );

    const recommendations: GapRecommendation[] = [
      ...unmappedRequirements.map((r: any) => ({
        requirementId: r.id,
        requirementCode: r.code,
        requirementTitle: r.title,
        gapType: 'NO_CONTROL' as const,
        priorityScore: this.calculatePriorityScore(r, 'NO_CONTROL'),
        description: `Requirement ${r.code} has no mapped controls. Map existing controls or create new ones to address this gap.`,
      })),
      ...failingControls.map((r: any) => ({
        requirementId: r.id,
        requirementCode: r.code,
        requirementTitle: r.title,
        gapType: 'FAILING_CONTROL' as const,
        priorityScore: this.calculatePriorityScore(r, 'FAILING_CONTROL'),
        description: `Requirement ${r.code} has mapped controls with failing test results. Review and remediate the control deficiencies.`,
      })),
    ];

    recommendations.sort((a, b) => b.priorityScore - a.priorityScore);

    const totalRequirements = framework.requirements?.length ?? 0;
    const compliant = domains.reduce((acc, d) => acc + d.compliant, 0);
    const partial = (framework.requirements ?? []).filter(
      (r: any) =>
        this.evaluateRequirementCompliance(r.requirement_mappings) === 'PARTIAL',
    ).length;
    const nonCompliant = totalRequirements - compliant - partial;

    return {
      frameworkId: framework.id,
      frameworkName: framework.name,
      frameworkCode: framework.code,
      domains,
      gapAnalysis: {
        unmappedRequirements: unmappedRequirements.length,
        failingControls: failingControls.length,
        recommendations,
      },
      summary: {
        totalRequirements,
        compliant,
        partial,
        nonCompliant,
        compliancePercentage:
          totalRequirements > 0
            ? Math.round((compliant / totalRequirements) * 10000) / 100
            : 0,
      },
    };
  }

  // ----------------------------------------------------------------
  // GAP ANALYSIS — cross-framework or single framework
  // ----------------------------------------------------------------
  async getGapAnalysis(
    tenantId: string,
    query: GapAnalysisQueryDto,
  ): Promise<GapAnalysisResponse> {
    const baseWhere = query.frameworkId
      ? { id: query.frameworkId, deleted_at: null }
      : tenantFrameworkWhere(tenantId);

    const frameworks = await (this.prisma as any).framework.findMany({
      where: baseWhere,
      include: {
        requirements: {
          include: {
            requirement_mappings: {
              where: { tenant_id: tenantId },
              include: {
                control: {
                  select: {
                    id: true,
                    code: true,
                    title: true,
                    status: true,
                    deleted_at: true,
                    tests: {
                      orderBy: { tested_at: 'desc' },
                      take: 1,
                      select: { status: true, tested_at: true },
                    },
                  },
                },
              },
            },
          },
        },
      },
    });

    const allControlIds: string[] = [];
    for (const fw of frameworks) {
      for (const req of fw.requirements ?? []) {
        for (const m of req.requirement_mappings ?? []) {
          if (m.control?.id) allControlIds.push(m.control.id);
        }
      }
    }

    const evidenceLinks = await this.getEvidenceLinksByControls(tenantId, allControlIds);
    const staleThreshold = dayjs().subtract(STALE_EVIDENCE_DAYS, 'days').toDate();
    const evidenceDates = await this.getLatestEvidenceDates(tenantId, allControlIds);

    const gaps: GapAnalysisItem[] = [];

    for (const fw of frameworks) {
      for (const req of fw.requirements ?? []) {
        const mappings = req.requirement_mappings ?? [];

        if (mappings.length === 0) {
          gaps.push({
            requirementId: req.id,
            requirementCode: req.code,
            requirementTitle: req.title,
            domain: req.domain,
            frameworkId: fw.id,
            frameworkCode: fw.code,
            gapType: 'NO_CONTROL',
            priorityScore: this.calculatePriorityScore(req, 'NO_CONTROL'),
            details: 'No controls are mapped to this requirement.',
          });
          continue;
        }

        const controlHealthList: MappedControlHealth[] = mappings.map((m: any) => ({
          controlId: m.control?.id,
          controlCode: m.control?.code,
          controlTitle: m.control?.title,
          controlStatus: m.control?.status,
          lastTestResult: m.control?.tests?.[0]?.status ?? null,
          lastTestedAt: m.control?.tests?.[0]?.tested_at?.toISOString() ?? null,
          mappingStrength: m.mapping_strength,
        }));

        const hasFailingControl = mappings.some(
          (m: any) =>
            m.control?.status === 'ACTIVE' &&
            m.control?.tests?.[0]?.status === 'FAILED',
        );
        if (hasFailingControl) {
          gaps.push({
            requirementId: req.id,
            requirementCode: req.code,
            requirementTitle: req.title,
            domain: req.domain,
            frameworkId: fw.id,
            frameworkCode: fw.code,
            gapType: 'FAILING_CONTROL',
            priorityScore: this.calculatePriorityScore(req, 'FAILING_CONTROL'),
            details: 'One or more mapped controls have failing test results.',
            mappedControls: controlHealthList,
          });
        }

        const hasNoEvidence = mappings.every(
          (m: any) => (evidenceLinks.get(m.control?.id) ?? 0) === 0,
        );
        if (hasNoEvidence && mappings.length > 0) {
          gaps.push({
            requirementId: req.id,
            requirementCode: req.code,
            requirementTitle: req.title,
            domain: req.domain,
            frameworkId: fw.id,
            frameworkCode: fw.code,
            gapType: 'NO_EVIDENCE',
            priorityScore: this.calculatePriorityScore(req, 'NO_EVIDENCE'),
            details: 'Mapped controls have no linked evidence.',
            mappedControls: controlHealthList,
          });
        }

        const allStale = mappings.every((m: any) => {
          const latestDate = evidenceDates.get(m.control?.id);
          return latestDate && latestDate < staleThreshold;
        });
        if (allStale && mappings.length > 0 && !hasNoEvidence) {
          gaps.push({
            requirementId: req.id,
            requirementCode: req.code,
            requirementTitle: req.title,
            domain: req.domain,
            frameworkId: fw.id,
            frameworkCode: fw.code,
            gapType: 'STALE_EVIDENCE',
            priorityScore: this.calculatePriorityScore(req, 'STALE_EVIDENCE'),
            details: `All linked evidence is older than ${STALE_EVIDENCE_DAYS} days.`,
            mappedControls: controlHealthList,
          });
        }
      }
    }

    gaps.sort((a, b) => b.priorityScore - a.priorityScore);

    return {
      gaps,
      summary: {
        totalGaps: gaps.length,
        noControlGaps: gaps.filter((g) => g.gapType === 'NO_CONTROL').length,
        failingControlGaps: gaps.filter((g) => g.gapType === 'FAILING_CONTROL').length,
        noEvidenceGaps: gaps.filter((g) => g.gapType === 'NO_EVIDENCE').length,
        staleEvidenceGaps: gaps.filter((g) => g.gapType === 'STALE_EVIDENCE').length,
        criticalGaps: gaps.filter((g) => g.priorityScore >= 80).length,
      },
      generatedAt: new Date().toISOString(),
    };
  }

  // ----------------------------------------------------------------
  // CREATE ASSESSMENT — snapshot current compliance state
  // ----------------------------------------------------------------
  async createAssessment(
    tenantId: string,
    dto: CreateAssessmentDto,
    assessedById: string,
  ): Promise<any> {
    const framework = await (this.prisma as any).framework.findFirst({
      where: { id: dto.frameworkId, deleted_at: null },
    });
    if (!framework) {
      throw new NotFoundException(`Framework ${dto.frameworkId} not found`);
    }

    const detail = await this.getFrameworkDetail(tenantId, dto.frameworkId);
    const score = detail.summary.compliancePercentage;

    const assessment = await (this.prisma as any).complianceAssessment.create({
      data: {
        tenant_id: tenantId,
        framework_id: dto.frameworkId,
        title: dto.title,
        status: 'COMPLETED',
        assessed_by_id: assessedById,
        assessed_at: new Date(),
        score,
        notes: dto.notes ?? null,
      },
      include: {
        framework: { select: { id: true, code: true, name: true } },
        assessed_by: {
          select: { id: true, first_name: true, last_name: true, email: true },
        },
      },
    });

    this.logger.log(
      `Compliance assessment created: ${assessment.id} for framework ${framework.code} (score: ${score}%) in tenant ${tenantId}`,
    );

    return assessment;
  }

  // ----------------------------------------------------------------
  // GET SINGLE ASSESSMENT
  // ----------------------------------------------------------------
  async getAssessment(tenantId: string, assessmentId: string): Promise<any> {
    const assessment = await (this.prisma as any).complianceAssessment.findFirst({
      where: { id: assessmentId, tenant_id: tenantId },
      include: {
        framework: { select: { id: true, code: true, name: true } },
        assessed_by: {
          select: { id: true, first_name: true, last_name: true, email: true },
        },
      },
    });

    if (!assessment) {
      throw new NotFoundException(`Assessment ${assessmentId} not found`);
    }

    return assessment;
  }

  // ----------------------------------------------------------------
  // DELETE ASSESSMENT
  // ----------------------------------------------------------------
  async deleteAssessment(tenantId: string, assessmentId: string): Promise<void> {
    const assessment = await (this.prisma as any).complianceAssessment.findFirst({
      where: { id: assessmentId, tenant_id: tenantId },
    });

    if (!assessment) {
      throw new NotFoundException(`Assessment ${assessmentId} not found`);
    }

    await (this.prisma as any).complianceAssessment.delete({
      where: { id: assessmentId },
    });

    this.logger.log(`Assessment ${assessmentId} deleted in tenant ${tenantId}`);
  }

  // ----------------------------------------------------------------
  // LIST ASSESSMENTS — paginated list of past assessments
  // ----------------------------------------------------------------
  async listAssessments(
    tenantId: string,
    query: ComplianceQueryDto,
  ): Promise<PaginatedResponseDto<any>> {
    const { skip, limit = 20 } = query;

    const where: any = { tenant_id: tenantId };

    if (query.frameworkId) {
      where.framework_id = query.frameworkId;
    }
    if (query.dateFrom || query.dateTo) {
      where.assessed_at = {};
      if (query.dateFrom) where.assessed_at.gte = new Date(query.dateFrom);
      if (query.dateTo) where.assessed_at.lte = new Date(query.dateTo);
    }

    const [data, total] = await Promise.all([
      (this.prisma as any).complianceAssessment.findMany({
        where,
        skip,
        take: limit,
        orderBy: { assessed_at: 'desc' },
        include: {
          framework: { select: { id: true, code: true, name: true } },
          assessed_by: {
            select: { id: true, first_name: true, last_name: true, email: true },
          },
        },
      }),
      (this.prisma as any).complianceAssessment.count({ where }),
    ]);

    return PaginatedResponseDto.of(data, total, query);
  }

  // ----------------------------------------------------------------
  // ASSESSMENT COMPARISON — compare two assessments
  // ----------------------------------------------------------------
  async getAssessmentComparison(
    tenantId: string,
    assessmentId1: string,
    assessmentId2: string,
  ): Promise<AssessmentComparison> {
    const [assessment1, assessment2] = await Promise.all([
      (this.prisma as any).complianceAssessment.findFirst({
        where: { id: assessmentId1, tenant_id: tenantId },
        include: { framework: { select: { id: true, code: true, name: true } } },
      }),
      (this.prisma as any).complianceAssessment.findFirst({
        where: { id: assessmentId2, tenant_id: tenantId },
        include: { framework: { select: { id: true, code: true, name: true } } },
      }),
    ]);

    if (!assessment1) throw new NotFoundException(`Assessment ${assessmentId1} not found`);
    if (!assessment2) throw new NotFoundException(`Assessment ${assessmentId2} not found`);

    if (assessment1.framework_id !== assessment2.framework_id) {
      throw new BadRequestException(
        'Cannot compare assessments from different frameworks',
      );
    }

    const score1 = Number(assessment1.score ?? 0);
    const score2 = Number(assessment2.score ?? 0);
    const scoreDelta = Math.round((score2 - score1) * 100) / 100;

    const [earlier, later] =
      new Date(assessment1.assessed_at) <= new Date(assessment2.assessed_at)
        ? [assessment1, assessment2]
        : [assessment2, assessment1];

    const earlierScore = Number(earlier.score ?? 0);
    const laterScore = Number(later.score ?? 0);

    const improvements: string[] = [];
    const regressions: string[] = [];

    if (laterScore > earlierScore) {
      improvements.push(
        `Overall compliance improved from ${earlierScore}% to ${laterScore}% (+${Math.round((laterScore - earlierScore) * 100) / 100}%)`,
      );
    } else if (laterScore < earlierScore) {
      regressions.push(
        `Overall compliance declined from ${earlierScore}% to ${laterScore}% (${Math.round((laterScore - earlierScore) * 100) / 100}%)`,
      );
    }

    return {
      assessment1: {
        id: assessment1.id,
        title: assessment1.title,
        frameworkId: assessment1.framework_id,
        score: score1,
        assessedAt: assessment1.assessed_at?.toISOString() ?? null,
        status: assessment1.status,
      },
      assessment2: {
        id: assessment2.id,
        title: assessment2.title,
        frameworkId: assessment2.framework_id,
        score: score2,
        assessedAt: assessment2.assessed_at?.toISOString() ?? null,
        status: assessment2.status,
      },
      delta: {
        scoreDelta,
        newGaps: [],
        closedGaps: [],
        improvements,
        regressions,
      },
    };
  }

  // ----------------------------------------------------------------
  // COMPLIANCE TREND — monthly compliance % over time
  // ----------------------------------------------------------------
  async getComplianceTrend(
    tenantId: string,
    frameworkId: string | undefined,
    months: number,
  ): Promise<ComplianceTrendResponse | ComplianceTrendResponse[]> {
    if (!frameworkId) {
      const frameworks = await (this.prisma as any).framework.findMany({
        where: tenantFrameworkWhere(tenantId),
        select: { id: true, code: true, name: true },
      });

      const trends: ComplianceTrendResponse[] = await Promise.all(
        frameworks.map((fw: any) =>
          this.buildTrendForFramework(tenantId, fw.id, fw.code, fw.name, months),
        ),
      );

      return trends;
    }

    const framework = await (this.prisma as any).framework.findFirst({
      where: { id: frameworkId, deleted_at: null },
      select: { id: true, code: true, name: true },
    });

    if (!framework) {
      throw new NotFoundException(`Framework ${frameworkId} not found`);
    }

    return this.buildTrendForFramework(
      tenantId,
      framework.id,
      framework.code,
      framework.name,
      months,
    );
  }

  // ----------------------------------------------------------------
  // PRIVATE HELPERS
  // ----------------------------------------------------------------

  private async buildTrendForFramework(
    tenantId: string,
    frameworkId: string,
    frameworkCode: string,
    frameworkName: string,
    months: number,
  ): Promise<ComplianceTrendResponse> {
    const startDate = dayjs().subtract(months, 'months').startOf('month').toDate();

    const assessments = await (this.prisma as any).complianceAssessment.findMany({
      where: {
        tenant_id: tenantId,
        framework_id: frameworkId,
        assessed_at: { gte: startDate },
        status: 'COMPLETED',
      },
      orderBy: { assessed_at: 'asc' },
      select: { id: true, assessed_at: true, score: true },
    });

    const trend: ComplianceTrendPoint[] = [];
    for (let i = 0; i < months; i++) {
      const monthStart = dayjs().subtract(months - 1 - i, 'months').startOf('month');
      const monthEnd = monthStart.endOf('month');
      const monthLabel = monthStart.format('YYYY-MM');

      const monthAssessments = assessments.filter((a: any) => {
        const d = dayjs(a.assessed_at);
        return d.isAfter(monthStart.subtract(1, 'day')) && d.isBefore(monthEnd.add(1, 'day'));
      });

      const latest = monthAssessments.length
        ? monthAssessments[monthAssessments.length - 1]
        : null;

      trend.push({
        month: monthLabel,
        compliancePercentage: latest ? Number(latest.score) : 0,
        assessmentId: latest?.id ?? null,
      });
    }

    // Forward-fill: carry last known score into months with no assessment
    let lastKnownScore = 0;
    for (const point of trend) {
      if (point.compliancePercentage > 0) {
        lastKnownScore = point.compliancePercentage;
      } else if (lastKnownScore > 0 && !point.assessmentId) {
        point.compliancePercentage = lastKnownScore;
      }
    }

    return {
      frameworkId,
      frameworkCode,
      frameworkName,
      trend,
      generatedAt: new Date().toISOString(),
    };
  }

  /**
   * Evaluate compliance status for a requirement based on its mapped controls.
   * COMPLIANT: at least one ACTIVE control with PASSED last test
   * PARTIAL: has active mapped controls but none fully passing (some tested)
   * NOT_ASSESSED: has active controls but none have been tested
   * NON_COMPLIANT: no mapped controls, or all active controls are failing
   */
  private evaluateRequirementCompliance(
    mappings: any[],
  ): 'COMPLIANT' | 'PARTIAL' | 'NON_COMPLIANT' | 'NOT_ASSESSED' {
    if (!mappings || mappings.length === 0) return 'NON_COMPLIANT';

    const activeControls = mappings.filter(
      (m: any) => m.control?.status === 'ACTIVE' && !m.control?.deleted_at,
    );

    if (activeControls.length === 0) return 'NON_COMPLIANT';

    const hasPassingControl = activeControls.some(
      (m: any) => m.control?.tests?.[0]?.status === 'PASSED',
    );

    if (hasPassingControl) return 'COMPLIANT';

    const hasTestedControl = activeControls.some(
      (m: any) => m.control?.tests?.length > 0,
    );

    if (hasTestedControl) return 'PARTIAL';

    return 'NOT_ASSESSED';
  }

  private calculatePriorityScore(
    requirement: any,
    gapType: 'NO_CONTROL' | 'FAILING_CONTROL' | 'NO_EVIDENCE' | 'STALE_EVIDENCE',
  ): number {
    const baseScores: Record<string, number> = {
      NO_CONTROL: 90,
      FAILING_CONTROL: 85,
      NO_EVIDENCE: 60,
      STALE_EVIDENCE: 40,
    };

    let score = baseScores[gapType] ?? 50;

    if (!requirement.parent_id) {
      score = Math.min(100, score + 5);
    }

    return score;
  }

  private async getEvidenceLinksByControls(
    tenantId: string,
    controlIds: string[],
  ): Promise<Map<string, number>> {
    if (controlIds.length === 0) return new Map();

    const uniqueIds = [...new Set(controlIds)];

    const links = await (this.prisma as any).evidenceLink.groupBy({
      by: ['entity_id'],
      where: {
        tenant_id: tenantId,
        entity_type: 'CONTROL',
        entity_id: { in: uniqueIds },
        evidence_item: { deleted_at: null },
      },
      _count: { entity_id: true },
    });

    const map = new Map<string, number>();
    for (const link of links) {
      map.set(link.entity_id, link._count.entity_id);
    }
    return map;
  }

  private async getLatestEvidenceDates(
    tenantId: string,
    controlIds: string[],
  ): Promise<Map<string, Date>> {
    if (controlIds.length === 0) return new Map();

    const uniqueIds = [...new Set(controlIds)];

    const links = await (this.prisma as any).evidenceLink.findMany({
      where: {
        tenant_id: tenantId,
        entity_type: 'CONTROL',
        entity_id: { in: uniqueIds },
      },
      include: {
        evidence_item: {
          select: { created_at: true, deleted_at: true },
        },
      },
      orderBy: { created_at: 'desc' },
    });

    const map = new Map<string, Date>();
    for (const link of links) {
      if (link.evidence_item?.deleted_at) continue;
      const existing = map.get(link.entity_id);
      const date = link.evidence_item?.created_at;
      if (date && (!existing || date > existing)) {
        map.set(link.entity_id, date);
      }
    }
    return map;
  }

  private extractControlIds(requirements: any[]): string[] {
    const ids: string[] = [];
    for (const req of requirements ?? []) {
      for (const m of req.requirement_mappings ?? []) {
        if (m.control?.id) ids.push(m.control.id);
      }
    }
    return [...new Set(ids)];
  }
}
