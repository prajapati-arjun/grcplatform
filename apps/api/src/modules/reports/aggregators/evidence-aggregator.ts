import { Injectable, Logger } from '@nestjs/common';
import dayjs from 'dayjs';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../database/prisma.service';
import { ReportParametersDto } from '../dto/create-report.dto';

export interface EvidenceStatusData {
  generatedAt: string;
  totalEvidence: number;
  evidenceByStatus: Record<string, number>;
  freshnessBreakdown: FreshnessBucket[];
  expiringEvidence: ExpiringEvidenceItem[];
  coverageByControl: ControlCoverageItem[];
  overallCoveragePercent: number;
}

interface FreshnessBucket {
  label: string;
  count: number;
  percent: number;
}

interface ExpiringEvidenceItem {
  id: string;
  title: string;
  fileName: string;
  expiresAt: string;
  daysUntilExpiry: number;
  controlCode: string | null;
  controlTitle: string | null;
  status: string;
}

interface ControlCoverageItem {
  controlId: string;
  controlCode: string;
  controlTitle: string;
  evidenceCount: number;
  latestEvidenceDate: string | null;
  hasCurrentEvidence: boolean;
  oldestEvidenceDays: number | null;
}

@Injectable()
export class EvidenceAggregator {
  private readonly logger = new Logger(EvidenceAggregator.name);

  constructor(private readonly prisma: PrismaService) {}

  async aggregate(
    tenantId: string,
    _parameters?: ReportParametersDto,
  ): Promise<EvidenceStatusData> {
    this.logger.log(`Aggregating evidence status data for tenant ${tenantId}`);

    const now = dayjs();
    const ninetyDaysFromNow = now.add(90, 'days').toDate();

    const [allEvidence, controls, expiringEvidenceRaw] = await Promise.all([
      this.prisma.evidenceItem.findMany({
        where: { tenant_id: tenantId, deleted_at: null },
        include: {
          // Polymorphic control links
          links: {
            where: { entity_type: 'CONTROL' },
            select: { entity_id: true },
          },
        },
        orderBy: { created_at: 'desc' },
      }),

      this.prisma.control.findMany({
        where: { tenant_id: tenantId, deleted_at: null },
        select: { id: true, code: true, title: true },
      }),

      this.prisma.evidenceItem.findMany({
        where: {
          tenant_id: tenantId,
          deleted_at: null,
          valid_until: { lte: ninetyDaysFromNow, gte: new Date() },
        },
        include: {
          links: {
            where: { entity_type: 'CONTROL' },
            select: { entity_id: true },
          },
        },
        orderBy: { valid_until: 'asc' },
      }),
    ]);

    // Build control lookup map for fast title/code resolution in expiring
    // list (the EvidenceLink table only stores IDs, not denormalized fields).
    const controlMap = new Map<string, { code: string; title: string }>();
    for (const c of controls) {
      controlMap.set(c.id, { code: c.code, title: c.title });
    }

    // Evidence by review_status
    const evidenceByStatus: Record<string, number> = {};
    for (const ev of allEvidence) {
      evidenceByStatus[ev.review_status] =
        (evidenceByStatus[ev.review_status] ?? 0) + 1;
    }

    // Freshness (based on updated_at / created_at)
    let fresh = 0;
    let aging = 0;
    let stale = 0;
    let expired = 0;

    for (const ev of allEvidence) {
      const ageInDays = now.diff(
        dayjs(ev.updated_at ?? ev.created_at),
        'day',
      );
      if (ageInDays < 30) fresh++;
      else if (ageInDays < 90) aging++;
      else if (ageInDays < 180) stale++;
      else expired++;
    }

    const total = allEvidence.length || 1;
    const freshnessBreakdown: FreshnessBucket[] = [
      { label: 'Fresh (< 30 days)', count: fresh, percent: Math.round((fresh / total) * 100) },
      { label: 'Aging (30-90 days)', count: aging, percent: Math.round((aging / total) * 100) },
      { label: 'Stale (90-180 days)', count: stale, percent: Math.round((stale / total) * 100) },
      { label: 'Expired (> 180 days)', count: expired, percent: Math.round((expired / total) * 100) },
    ];

    const expiringEvidence: ExpiringEvidenceItem[] = expiringEvidenceRaw.map(
      (ev: any) => {
        const firstControlId = ev.links?.[0]?.entity_id ?? null;
        const ctrl = firstControlId ? controlMap.get(firstControlId) : undefined;
        return {
          id: ev.id,
          title: ev.name,
          fileName: ev.object_key?.split('/').pop() ?? '',
          expiresAt: ev.valid_until?.toISOString() ?? '',
          daysUntilExpiry: dayjs(ev.valid_until).diff(now, 'day'),
          controlCode: ctrl?.code ?? null,
          controlTitle: ctrl?.title ?? null,
          status: ev.review_status,
        };
      },
    );

    // Coverage by control (each evidence link contributes to its controls)
    const controlEvidenceMap = new Map<
      string,
      { count: number; latestDate: Date | null }
    >();

    for (const ev of allEvidence as any[]) {
      const linkedControlIds = (ev.links ?? [])
        .map((l: any) => l.entity_id as string)
        .filter(Boolean);
      const evDate: Date | null = ev.updated_at ?? ev.created_at ?? null;

      for (const cid of linkedControlIds) {
        const existing = controlEvidenceMap.get(cid);
        if (!existing) {
          controlEvidenceMap.set(cid, { count: 1, latestDate: evDate });
        } else {
          existing.count++;
          if (evDate && (!existing.latestDate || evDate > existing.latestDate)) {
            existing.latestDate = evDate;
          }
        }
      }
    }

    const coverageByControl: ControlCoverageItem[] = controls.map((ctrl: any) => {
      const data = controlEvidenceMap.get(ctrl.id);
      const latestDate = data?.latestDate ?? null;
      const ageDays = latestDate ? now.diff(dayjs(latestDate), 'day') : null;

      return {
        controlId: ctrl.id,
        controlCode: ctrl.code,
        controlTitle: ctrl.title,
        evidenceCount: data?.count ?? 0,
        latestEvidenceDate: latestDate?.toISOString() ?? null,
        hasCurrentEvidence: ageDays !== null && ageDays < 90,
        oldestEvidenceDays: ageDays,
      };
    });

    const coveredControls = coverageByControl.filter(
      (c) => c.hasCurrentEvidence,
    ).length;
    const overallCoveragePercent =
      controls.length > 0
        ? Math.round((coveredControls / controls.length) * 100)
        : 0;

    return {
      generatedAt: new Date().toISOString(),
      totalEvidence: allEvidence.length,
      evidenceByStatus,
      freshnessBreakdown,
      expiringEvidence,
      coverageByControl,
      overallCoveragePercent,
    };
  }
}
