import { Injectable, Logger } from '@nestjs/common';
import { AuditStatus, FindingStatus, RiskStatus } from '@prisma/client';
import dayjs from 'dayjs';
import { PrismaService } from '../../database/prisma.service';

// Work-queue enum allowlists. Using explicit `in` lists rather than
// `notIn` so that newly added enum values don't silently count as "open"
// and inflate dashboard numbers.
const ACTIVE_FINDING_STATUSES: FindingStatus[] = [
  FindingStatus.OPEN,
  FindingStatus.IN_REMEDIATION,
  FindingStatus.REOPENED,
];
const ACTIVE_RISK_STATUSES: RiskStatus[] = [
  RiskStatus.OPEN,
  RiskStatus.MITIGATED,
  RiskStatus.TRANSFERRED,
];
const ACTIVE_AUDIT_STATUSES: AuditStatus[] = [
  AuditStatus.PLANNED,
  AuditStatus.IN_PROGRESS,
  AuditStatus.FIELDWORK,
  AuditStatus.REVIEW,
];

/**
 * DashboardService
 *
 * Produces the executive + operator dashboard payloads. Both endpoints
 * return camelCase at the top level — the frontend's `useLiveDashboard`
 * hook passes responses through a `snake_case → camelCase` transformer
 * so camelCase already-shaped output is idempotent.
 *
 * PHASE 4a.1 (2026-04-19): Rewritten against the real Prisma schema. The
 * prior implementation used `(this.prisma as any).auditFinding` and
 * `(this.prisma as any).evidence`, which silenced type errors from models
 * that don't exist (the real names are `Finding` and `EvidenceItem`), so
 * every invocation threw at runtime. It also used camelCase field names
 * (`tenantId`, `deletedAt`, `dueDate`) against a schema that uses
 * snake_case identifiers with `@map` column aliases, so even where the
 * model existed, WHERE clauses did not match Prisma's expected input
 * types. All casts have been removed — TypeScript now enforces the
 * contract and snake_case field names match the schema exactly.
 */
@Injectable()
export class DashboardService {
  private readonly logger = new Logger(DashboardService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Executive dashboard — aggregated tenant posture.
   *
   * Returns the shape expected by the web app's `DashboardMetrics` type
   * (apps/web/src/types/api.ts). All `*Change` deltas are 0 until a
   * dashboard-snapshot table is added in a follow-up (tracked: F-snapshots).
   */
  async getExecutiveDashboard(tenantId: string) {
    const now = new Date();
    const thirtyDaysAgo = dayjs().subtract(30, 'days').toDate();

    const [
      totalControls,
      openFindings,
      findingsBySeverityRows,
      activeRisks,
      pendingEvidence,
      overdueFindings,
      exceptionCount,
      recentActivityRows,
      frameworks,
      riskHeatmapRows,
    ] = await Promise.all([
      this.prisma.control.count({
        where: { tenant_id: tenantId, deleted_at: null },
      }),

      this.prisma.finding.count({
        where: {
          tenant_id: tenantId,
          status: { in: ACTIVE_FINDING_STATUSES },
        },
      }),

      this.prisma.finding.groupBy({
        by: ['severity'],
        where: {
          tenant_id: tenantId,
          status: { in: ACTIVE_FINDING_STATUSES },
        },
        _count: { severity: true },
      }),

      this.prisma.risk.count({
        where: {
          tenant_id: tenantId,
          deleted_at: null,
          status: { in: ACTIVE_RISK_STATUSES },
        },
      }),

      this.prisma.evidenceItem.count({
        where: {
          tenant_id: tenantId,
          deleted_at: null,
          review_status: 'PENDING',
        },
      }),

      this.prisma.finding.findMany({
        where: {
          tenant_id: tenantId,
          status: { in: ACTIVE_FINDING_STATUSES },
          due_date: { lt: now },
        },
        include: {
          owner: { select: { first_name: true, last_name: true } },
          control: { select: { code: true } },
        },
        orderBy: { due_date: 'asc' },
        take: 10,
      }),

      this.prisma.exception.count({
        where: { tenant_id: tenantId, status: 'APPROVED' },
      }),

      this.prisma.activityLog.findMany({
        where: { tenant_id: tenantId, timestamp: { gte: thirtyDaysAgo } },
        orderBy: { timestamp: 'desc' },
        take: 10,
        include: {
          actor: { select: { id: true, first_name: true, last_name: true } },
        },
      }),

      this.prisma.framework.findMany({
        where: {
          tenantFrameworks: {
            some: { tenant_id: tenantId, is_active: true },
          },
        },
        select: {
          id: true,
          name: true,
          short_name: true,
          requirements: {
            select: {
              id: true,
              requirement_mappings: {
                where: { tenant_id: tenantId },
                select: {
                  control: {
                    select: { status: true, deleted_at: true },
                  },
                },
              },
            },
          },
        },
      }),

      // Risk heat-map uses residual likelihood x impact. Groups rows with
      // the same cell together so the UI only plots unique buckets.
      this.prisma.risk.groupBy({
        by: ['residual_likelihood', 'residual_impact'],
        where: {
          tenant_id: tenantId,
          deleted_at: null,
          status: { notIn: ['CLOSED'] },
        },
        _count: { id: true },
      }),
    ]);

    // Severity bucket → count (lowercase keys match DashboardMetrics.findingsBySeverity)
    const findingsBySeverity = {
      critical: 0,
      high: 0,
      medium: 0,
      low: 0,
    };
    for (const row of findingsBySeverityRows) {
      const key = row.severity.toLowerCase() as keyof typeof findingsBySeverity;
      if (key in findingsBySeverity) {
        // Prisma types _count as optional on groupBy rows because the
        // shape depends on the _count selection; we requested `severity`
        // so it's always present at runtime, but narrow defensively.
        findingsBySeverity[key] = row._count?.severity ?? 0;
      }
    }

    // Framework readiness: (# requirements with an ACTIVE mapped control) / (total requirements)
    const frameworkReadiness = frameworks.map((fw) => {
      const totalRequirements = fw.requirements.length;
      let covered = 0;
      for (const req of fw.requirements) {
        const hasActive = req.requirement_mappings.some(
          (m) => m.control.status === 'ACTIVE' && m.control.deleted_at === null,
        );
        if (hasActive) covered += 1;
      }
      const score =
        totalRequirements > 0
          ? Math.round((covered / totalRequirements) * 100)
          : 0;
      return {
        frameworkId: fw.id,
        name: fw.name,
        shortName: fw.short_name ?? fw.name,
        score,
      };
    });

    const complianceScore =
      frameworkReadiness.length > 0
        ? Math.round(
            frameworkReadiness.reduce((acc, f) => acc + f.score, 0) /
              frameworkReadiness.length,
          )
        : 0;

    const riskHeatmap = riskHeatmapRows.map((row) => ({
      likelihood: row.residual_likelihood,
      impact: row.residual_impact,
      count: row._count?.id ?? 0,
    }));

    const overdueItems = overdueFindings.map((f) => {
      const ownerName = f.owner
        ? `${f.owner.first_name} ${f.owner.last_name}`.trim()
        : 'Unassigned';
      const daysOverdue = f.due_date
        ? Math.max(
            0,
            Math.floor(
              (now.getTime() - f.due_date.getTime()) / (1000 * 60 * 60 * 24),
            ),
          )
        : 0;
      return {
        id: f.id,
        type: 'finding' as const,
        title: f.title,
        code: f.control?.code ?? '',
        dueDate: f.due_date?.toISOString() ?? '',
        owner: ownerName,
        severity: f.severity.toLowerCase() as
          | 'critical'
          | 'high'
          | 'medium'
          | 'low',
        daysOverdue,
      };
    });

    const recentActivity = recentActivityRows.map((a) => ({
      id: a.id,
      action: a.action,
      entity: a.entity_type,
      entityId: a.entity_id,
      entityCode: a.entity_name ?? a.entity_id,
      user: {
        id: a.actor.id,
        fullName: `${a.actor.first_name} ${a.actor.last_name}`.trim(),
        avatar: '',
      },
      timestamp: a.timestamp.toISOString(),
      type: a.action.split(' ')[0].toLowerCase(),
    }));

    return {
      complianceScore,
      complianceScoreChange: 0,
      openFindings,
      openFindingsChange: 0,
      activeRisks,
      activeRisksChange: 0,
      evidencePending: pendingEvidence,
      evidencePendingChange: 0,
      findingsBySeverity,
      frameworkReadiness,
      riskHeatmap,
      overdueItems,
      recentActivity,
      // Auxiliary counters the UI may want to surface later.
      totalControls,
      activeExceptions: exceptionCount,
      generatedAt: new Date().toISOString(),
    };
  }

  /**
   * Operator / daily-driver dashboard — surfaces the caller's workload:
   * their audit requests, evidence queues, and due controls.
   */
  async getOperatorDashboard(tenantId: string, userId: string) {
    const now = new Date();
    const sevenDaysFromNow = dayjs().add(7, 'days').toDate();
    const thirtyDaysFromNow = dayjs().add(30, 'days').toDate();

    const [
      myAssignedAuditRequests,
      pendingEvidence,
      controlsDueForTesting,
      upcomingAuditDeadlines,
      myOpenFindings,
      unreadNotifications,
    ] = await Promise.all([
      this.prisma.auditRequest.findMany({
        where: {
          tenant_id: tenantId,
          assignee_id: userId,
          status: { notIn: ['ACCEPTED', 'CLOSED'] },
        },
        take: 10,
        orderBy: { due_date: 'asc' },
        include: {
          audit: { select: { id: true, title: true } },
          control: { select: { id: true, code: true, title: true } },
        },
      }),

      this.prisma.evidenceItem.count({
        where: {
          tenant_id: tenantId,
          deleted_at: null,
          review_status: 'PENDING',
        },
      }),

      // Controls whose next_test_due_at falls in the next 30 days — the
      // "health calendar" for this user's cohort. We don't filter by owner
      // here since ops teams triage the whole backlog in this view.
      this.prisma.control.findMany({
        where: {
          tenant_id: tenantId,
          deleted_at: null,
          next_test_due_at: { gte: now, lte: thirtyDaysFromNow },
        },
        take: 10,
        orderBy: { next_test_due_at: 'asc' },
        select: {
          id: true,
          code: true,
          title: true,
          next_test_due_at: true,
          owner_user_id: true,
        },
      }),

      this.prisma.audit.findMany({
        where: {
          tenant_id: tenantId,
          status: { in: ACTIVE_AUDIT_STATUSES },
          end_date: { gte: now, lte: sevenDaysFromNow },
        },
        take: 5,
        orderBy: { end_date: 'asc' },
        select: {
          id: true,
          code: true,
          title: true,
          end_date: true,
          status: true,
        },
      }),

      this.prisma.finding.count({
        where: {
          tenant_id: tenantId,
          owner_user_id: userId,
          status: { in: ACTIVE_FINDING_STATUSES },
        },
      }),

      this.prisma.notification.findMany({
        where: { user_id: userId, is_read: false },
        take: 5,
        orderBy: { created_at: 'desc' },
      }),
    ]);

    return {
      myTasks: {
        pendingAuditRequests: myAssignedAuditRequests,
        pendingAuditRequestsCount: myAssignedAuditRequests.length,
      },
      evidence: {
        pendingReviewCount: pendingEvidence,
      },
      controls: {
        dueForTesting: controlsDueForTesting,
        dueForTestingCount: controlsDueForTesting.length,
      },
      audits: {
        upcomingDeadlines: upcomingAuditDeadlines,
      },
      findings: {
        openCount: myOpenFindings,
      },
      notifications: {
        unread: unreadNotifications,
        unreadCount: unreadNotifications.length,
      },
      generatedAt: new Date().toISOString(),
    };
  }
}
