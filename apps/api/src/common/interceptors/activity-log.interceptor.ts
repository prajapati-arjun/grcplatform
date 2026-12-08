import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
  Logger,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { tap, catchError } from 'rxjs/operators';
import { PrismaService } from '../../database/prisma.service';

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

@Injectable()
export class ActivityLogInterceptor implements NestInterceptor {
  private readonly logger = new Logger(ActivityLogInterceptor.name);

  constructor(private readonly prisma: PrismaService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context.switchToHttp().getRequest();
    const { method, url, user, tenantId, body, params, headers, ip } = request;

    // Only log mutating operations
    if (!MUTATING_METHODS.has(method)) {
      return next.handle();
    }

    // Skip if no authenticated user (public endpoints, health checks)
    if (!user?.id) {
      return next.handle();
    }

    const startTime = Date.now();
    const requestId: string =
      headers['x-request-id'] ??
      headers['x-correlation-id'] ??
      crypto.randomUUID();

    return next.handle().pipe(
      tap((responseBody: any) => {
        const duration = Date.now() - startTime;
        const entityId: string | null =
          params?.id ?? responseBody?.data?.id ?? responseBody?.id ?? null;

        // entity_id is non-nullable in the schema — skip if unresolved
        if (!entityId) return;

        const entityType = this.extractEntityType(url);
        const action = this.mapMethodToAction(method);

        // Fire and forget — do not block the response
        this.writeActivityLog({
          tenantId: tenantId ?? user.tenantId ?? user.activeTenantId,
          actorId: user.id,
          actorEmail: user.email ?? '',
          action,
          entityType,
          entityId,
          metadata: {
            method,
            url,
            duration,
            body: this.sanitizeBody(body),
          },
          ipAddress: (headers['x-forwarded-for'] ?? ip ?? '').toString().split(',')[0].trim(),
          userAgent: (headers['user-agent'] ?? '').toString(),
          requestId,
        }).catch((err: Error) => {
          this.logger.error('Failed to write activity log', err.message);
        });
      }),
      catchError((err) => {
        throw err;
      }),
    );
  }

  private async writeActivityLog(entry: {
    tenantId: string;
    actorId: string;
    actorEmail: string;
    action: string;
    entityType: string;
    entityId: string;
    metadata: Record<string, unknown>;
    ipAddress: string;
    userAgent: string;
    requestId: string;
  }): Promise<void> {
    try {
      await (this.prisma as any).activityLog.create({
        data: {
          tenant_id: entry.tenantId,
          actor_id: entry.actorId,
          actor_email: entry.actorEmail,
          action: entry.action,
          entity_type: entry.entityType,
          entity_id: entry.entityId,
          metadata: entry.metadata,
          ip_address: entry.ipAddress,
          user_agent: entry.userAgent,
          request_id: entry.requestId,
        },
      });
    } catch (error) {
      this.logger.warn('Activity log write failed (non-critical)', error);
    }
  }

  private extractEntityType(url: string): string {
    // Extract entity type from URL path, e.g. /api/v1/controls/123 → controls
    const segments = url.split('/').filter(Boolean);
    // Find the segment after 'v1' or 'api'
    const apiIdx = segments.findIndex((s) => /^v\d+$/.test(s));
    const entitySegment = apiIdx >= 0 ? segments[apiIdx + 1] : segments[1];
    return entitySegment ?? 'unknown';
  }

  private mapMethodToAction(method: string): string {
    const map: Record<string, string> = {
      POST: 'CREATE',
      PUT: 'UPDATE',
      PATCH: 'UPDATE',
      DELETE: 'DELETE',
    };
    return map[method] ?? method;
  }

  private sanitizeBody(body: Record<string, unknown>): Record<string, unknown> {
    if (!body || typeof body !== 'object') return {};
    const sensitive = new Set(['password', 'token', 'secret', 'apiKey', 'accessKey', 'privateKey']);
    return Object.fromEntries(
      Object.entries(body).filter(([key]) => !sensitive.has(key)),
    );
  }
}
