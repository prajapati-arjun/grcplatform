import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../database/prisma.service';
import { ReportParametersDto } from '../dto/create-report.dto';

export interface CompliancePostureData {
  generatedAt: string;
  overallCompliancePercent: number;
  frameworks: FrameworkCompliance[];
  gapAnalysis: GapAnalysisItem[];
  controlStatusBreakdown: Record<string, number>;
  totalControls: number;
  totalRequirements: number;
}

interface FrameworkCompliance {
  frameworkId: string;
  frameworkName: string;
  shortName: string;
  totalRequirements: number;
  metRequirements: number;
  partialRequirements: number;
  notMetRequirements: number;
  compliancePercent: number;
  controlsByStatus: Record<string, number>;
}

interface GapAnalysisItem {
  frameworkId: string;
  frameworkName: string;
  requirementId: string;
  requirementCode: string;
  requirementTitle: string;
  status: 'NOT_COVERED' | 'PARTIALLY_COVERED' | 'COVERED';
  mappedControlsCount: number;
  activeControlsCount: number;
}

@Injectable()
export class ComplianceAggregator {
  private readonly logger = new Logger(ComplianceAggregator.name);

  constructor(private readonly prisma: PrismaService) {}

  async aggregate(
    tenantId: string,
    parameters?: ReportParametersDto,
  ): Promise<CompliancePostureData> {
    this.logger.log(`Aggregating compliance posture data for tenant ${tenantId}`);

    const frameworkFilter: Prisma.FrameworkWhereInput = {
      deleted_at: null,
      AND: [
        { OR: [{ tenant_id: tenantId }, { is_global: true }] },
        { tenantFrameworks: { some: { tenant_id: tenantId, is_active: true } } },
      ],
    };

    if (parameters?.frameworkIds?.length) {
      frameworkFilter.id = { in: parameters.frameworkIds };
    }

    const frameworks = await this.prisma.framework.findMany({
      where: frameworkFilter,
      include: {
        requirements: {
          include: {
            requirement_mappings: {
              include: {
                control: {
                  select: {
                    id: true,
                    code: true,
                    title: true,
                    status: true,
                    tenant_id: true,
                    deleted_at: true,
                  },
                },
              },
            },
          },
        },
      },
    });

    const controlStatusCounts: Record<string, number> = {};
    const seenControlIds = new Set<string>();
    const frameworkResults: FrameworkCompliance[] = [];
    const gapAnalysis: GapAnalysisItem[] = [];
    let totalRequirements = 0;

    for (const fw of frameworks) {
      const fwControlsByStatus: Record<string, number> = {};
      let met = 0;
      let partial = 0;
      let notMet = 0;

      for (const req of fw.requirements ?? []) {
        totalRequirements++;
        const mappings = (req as any).requirement_mappings ?? [];
        const controls = mappings
          .map((m: any) => m.control)
          .filter(
            (c: any) =>
              c && c.tenant_id === tenantId && c.deleted_at === null,
          );
        const activeControls = controls.filter(
          (c: any) => c.status === 'ACTIVE',
        );

        for (const ctrl of controls) {
          if (!seenControlIds.has(ctrl.id)) {
            seenControlIds.add(ctrl.id);
            controlStatusCounts[ctrl.status] =
              (controlStatusCounts[ctrl.status] ?? 0) + 1;
          }
          fwControlsByStatus[ctrl.status] =
            (fwControlsByStatus[ctrl.status] ?? 0) + 1;
        }

        let gapStatus: GapAnalysisItem['status'];
        if (activeControls.length > 0 && activeControls.length === controls.length) {
          met++;
          gapStatus = 'COVERED';
        } else if (activeControls.length > 0) {
          partial++;
          gapStatus = 'PARTIALLY_COVERED';
        } else {
          notMet++;
          gapStatus = 'NOT_COVERED';
        }

        if (gapStatus !== 'COVERED') {
          gapAnalysis.push({
            frameworkId: fw.id,
            frameworkName: fw.name,
            requirementId: req.id,
            requirementCode: req.code ?? '',
            requirementTitle: req.title ?? '',
            status: gapStatus,
            mappedControlsCount: controls.length,
            activeControlsCount: activeControls.length,
          });
        }
      }

      const reqTotal = fw.requirements?.length ?? 0;
      const compliancePercent =
        reqTotal > 0 ? Math.round((met / reqTotal) * 100) : 0;

      frameworkResults.push({
        frameworkId: fw.id,
        frameworkName: fw.name,
        shortName: fw.short_name ?? fw.name,
        totalRequirements: reqTotal,
        metRequirements: met,
        partialRequirements: partial,
        notMetRequirements: notMet,
        compliancePercent,
        controlsByStatus: fwControlsByStatus,
      });
    }

    const overallCompliancePercent =
      frameworkResults.length > 0
        ? Math.round(
            frameworkResults.reduce((acc, f) => acc + f.compliancePercent, 0) /
              frameworkResults.length,
          )
        : 0;

    return {
      generatedAt: new Date().toISOString(),
      overallCompliancePercent,
      frameworks: frameworkResults,
      gapAnalysis,
      controlStatusBreakdown: controlStatusCounts,
      totalControls: seenControlIds.size,
      totalRequirements,
    };
  }
}
