import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';

@Injectable()
export class MyWorkService {
  constructor(private readonly prisma: PrismaService) {}

  async getMyWork(tenantId: string, userId: string) {
    const rows = await this.prisma.$queryRaw<
      Array<{
        my_findings: number;
        overdue_findings: number;
        evidence_pending: number;
        my_controls: number;
      }>
    >`
      SELECT
        (SELECT COUNT(*)::int FROM findings f WHERE f.tenant_id = ${tenantId}::uuid AND f.owner_user_id = ${userId}::uuid AND f.status <> 'CLOSED') AS my_findings,
        (SELECT COUNT(*)::int FROM findings f WHERE f.tenant_id = ${tenantId}::uuid AND f.owner_user_id = ${userId}::uuid AND f.status <> 'CLOSED' AND f.due_date IS NOT NULL AND f.due_date < NOW()) AS overdue_findings,
        (SELECT COUNT(*)::int FROM evidence_items e WHERE e.tenant_id = ${tenantId}::uuid AND e.review_status = 'PENDING') AS evidence_pending,
        (SELECT COUNT(*)::int FROM controls c WHERE c.tenant_id = ${tenantId}::uuid AND c.owner_user_id = ${userId}::uuid AND c.deleted_at IS NULL) AS my_controls
    `;
    const summary = rows[0] ?? {
      my_findings: 0,
      overdue_findings: 0,
      evidence_pending: 0,
      my_controls: 0,
    };

    return {
      counts: {
        actionItems: summary.my_findings + summary.evidence_pending,
        overdue: summary.overdue_findings,
        dueThisWeek: 0,
        myFindings: summary.my_findings,
        myControls: summary.my_controls,
      },
      items: [],
      meta: {
        total: summary.my_findings + summary.evidence_pending,
      },
    };
  }
}
