import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../database/prisma.service';
import { ReportParametersDto } from '../dto/create-report.dto';

export interface AuditSummaryData {
  generatedAt: string;
  totalAudits: number;
  auditsByStatus: Record<string, number>;
  totalFindings: number;
  findingsBySeverity: Record<string, number>;
  findingsByStatus: Record<string, number>;
  capaStatus: CapaStatusSummary;
  audits: AuditItem[];
  timeline: AuditTimelineEntry[];
}

interface CapaStatusSummary {
  total: number;
  open: number;
  inProgress: number;
  completed: number;
  overdue: number;
}

interface AuditItem {
  id: string;
  code: string;
  title: string;
  status: string;
  type: string;
  startDate: string | null;
  endDate: string | null;
  leadAuditor: string | null;
  findingsCount: number;
  findingsBySeverity: Record<string, number>;
}

interface AuditTimelineEntry {
  auditId: string;
  auditTitle: string;
  startDate: string | null;
  endDate: string | null;
  status: string;
}

@Injectable()
export class AuditAggregator {
  private readonly logger = new Logger(AuditAggregator.name);

  constructor(private readonly prisma: PrismaService) {}

  async aggregate(
    tenantId: string,
    parameters?: ReportParametersDto,
  ): Promise<AuditSummaryData> {
    this.logger.log(`Aggregating audit summary data for tenant ${tenantId}`);

    const auditWhere: Prisma.AuditWhereInput = { tenant_id: tenantId };

    if (parameters?.auditIds?.length) {
      auditWhere.id = { in: parameters.auditIds };
    }
    const startFilter: Prisma.DateTimeNullableFilter = {};
    if (parameters?.startDate) startFilter.gte = new Date(parameters.startDate);
    if (parameters?.endDate) startFilter.lte = new Date(parameters.endDate);
    if (Object.keys(startFilter).length > 0) auditWhere.start_date = startFilter;

    const [audits, allFindings, capaActions] = await Promise.all([
      this.prisma.audit.findMany({
        where: auditWhere,
        include: {
          lead_auditor: {
            select: { id: true, first_name: true, last_name: true },
          },
          findings: {
            select: {
              id: true,
              severity: true,
              status: true,
              title: true,
              due_date: true,
            },
          },
        },
        orderBy: { created_at: 'desc' },
      }),
      this.prisma.finding.findMany({
        where: { tenant_id: tenantId },
        select: {
          id: true,
          severity: true,
          status: true,
          due_date: true,
        },
      }),
      this.prisma.cAPAAction.findMany({
        where: { tenant_id: tenantId },
        select: {
          id: true,
          status: true,
          due_date: true,
          completed_at: true,
        },
      }),
    ]);

    const auditsByStatus: Record<string, number> = {};
    const findingsBySeverity: Record<string, number> = {};
    const findingsByStatus: Record<string, number> = {};
    const now = new Date();

    for (const finding of allFindings) {
      findingsBySeverity[finding.severity] =
        (findingsBySeverity[finding.severity] ?? 0) + 1;
      findingsByStatus[finding.status] =
        (findingsByStatus[finding.status] ?? 0) + 1;
    }

    const capaStatus: CapaStatusSummary = {
      total: capaActions.length,
      open: 0,
      inProgress: 0,
      completed: 0,
      overdue: 0,
    };

    for (const capa of capaActions) {
      switch (capa.status) {
        case 'OPEN':
          capaStatus.open++;
          break;
        case 'IN_PROGRESS':
          capaStatus.inProgress++;
          break;
        case 'COMPLETED':
          capaStatus.completed++;
          break;
        case 'OVERDUE':
          capaStatus.overdue++;
          break;
      }
      // Infer overdue when due_date lapsed and status isn't terminal
      if (
        capa.status !== 'COMPLETED' &&
        capa.status !== 'CANCELLED' &&
        capa.due_date &&
        capa.due_date < now &&
        capa.status !== 'OVERDUE'
      ) {
        capaStatus.overdue++;
      }
    }

    const auditItems: AuditItem[] = audits.map((a: any) => {
      auditsByStatus[a.status] = (auditsByStatus[a.status] ?? 0) + 1;

      const perAuditSeverity: Record<string, number> = {};
      for (const f of a.findings ?? []) {
        perAuditSeverity[f.severity] = (perAuditSeverity[f.severity] ?? 0) + 1;
      }

      const leadName = a.lead_auditor
        ? `${a.lead_auditor.first_name ?? ''} ${a.lead_auditor.last_name ?? ''}`.trim()
        : null;

      return {
        id: a.id,
        code: a.code ?? '',
        title: a.title,
        status: a.status,
        type: a.audit_type ?? 'INTERNAL',
        startDate: a.start_date?.toISOString() ?? null,
        endDate: a.end_date?.toISOString() ?? null,
        leadAuditor: leadName,
        findingsCount: a.findings?.length ?? 0,
        findingsBySeverity: perAuditSeverity,
      };
    });

    const timeline: AuditTimelineEntry[] = audits.map((a: any) => ({
      auditId: a.id,
      auditTitle: a.title,
      startDate: a.start_date?.toISOString() ?? null,
      endDate: a.end_date?.toISOString() ?? null,
      status: a.status,
    }));

    return {
      generatedAt: new Date().toISOString(),
      totalAudits: audits.length,
      auditsByStatus,
      totalFindings: allFindings.length,
      findingsBySeverity,
      findingsByStatus,
      capaStatus,
      audits: auditItems,
      timeline,
    };
  }
}
