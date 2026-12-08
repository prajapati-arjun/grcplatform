import {
  Injectable,
  NotFoundException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { Prisma } from '@prisma/client';
import { v4 as uuidv4 } from 'uuid';
import { PrismaService } from '../../database/prisma.service';
import {
  CreateReportDto,
  ReportType,
  ReportFormat,
  ReportStatus,
} from './dto/create-report.dto';
import { ReportQueryDto } from './dto/report-query.dto';
import { PaginatedResponseDto } from '../../common/dto/pagination.dto';
import { ComplianceAggregator } from './aggregators/compliance-aggregator';
import { RiskAggregator } from './aggregators/risk-aggregator';
import { AuditSummaryAggregator } from './aggregators/audit-summary.aggregator';
import { EvidenceStatusAggregator } from './aggregators/evidence-status.aggregator';
import { VendorRiskAggregator } from './aggregators/vendor-risk.aggregator';
import { ExecutiveAggregator } from './aggregators/executive-aggregator';
import { PdfGeneratorService } from './generators/pdf-generator.service';
import { ExcelGeneratorService } from './generators/excel-generator.service';

const REPORT_TYPE_TITLES: Record<ReportType, string> = {
  [ReportType.COMPLIANCE_POSTURE]: 'Compliance Posture Report',
  [ReportType.RISK_REGISTER]: 'Risk Register Report',
  [ReportType.AUDIT_SUMMARY]: 'Audit Summary Report',
  [ReportType.EVIDENCE_STATUS]: 'Evidence Status Report',
  [ReportType.VENDOR_RISK]: 'Vendor Risk Report',
  [ReportType.EXECUTIVE_DASHBOARD]: 'Executive Dashboard Report',
};

const FORMAT_CONTENT_TYPES: Record<ReportFormat, string> = {
  [ReportFormat.PDF]: 'application/pdf',
  [ReportFormat.XLSX]:
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  [ReportFormat.CSV]: 'text/csv',
};

const FORMAT_EXTENSIONS: Record<ReportFormat, string> = {
  [ReportFormat.PDF]: 'pdf',
  [ReportFormat.XLSX]: 'xlsx',
  [ReportFormat.CSV]: 'csv',
};

/**
 * Maps the user-supplied orderBy alias → real Prisma field on the Report
 * model. Prisma rejects unknown sort keys, so we normalize before querying.
 */
const REPORT_SORT_FIELD_MAP: Record<string, string> = {
  createdAt: 'created_at',
  created_at: 'created_at',
  updatedAt: 'updated_at',
  updated_at: 'updated_at',
  generatedAt: 'generated_at',
  generated_at: 'generated_at',
  name: 'name',
  status: 'status',
  type: 'type',
  format: 'format',
};

type ReportRecord = {
  id: string;
  tenant_id: string;
  name: string;
  type: ReportType;
  format: ReportFormat;
  status: ReportStatus;
  file_url: string | null;
  parameters: Prisma.JsonValue | null;
  generated_by: string;
  generated_at: Date | null;
  file_size: bigint | null;
  created_at: Date;
  updated_at: Date;
  deleted_at: Date | null;
};

@Injectable()
export class ReportsService {
  private readonly logger = new Logger(ReportsService.name);
  private readonly s3Client: S3Client;
  private readonly bucketName: string;
  private readonly presignedUrlExpiry: number;

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
    private readonly complianceAggregator: ComplianceAggregator,
    private readonly riskAggregator: RiskAggregator,
    private readonly auditSummaryAggregator: AuditSummaryAggregator,
    private readonly evidenceStatusAggregator: EvidenceStatusAggregator,
    private readonly vendorRiskAggregator: VendorRiskAggregator,
    private readonly executiveAggregator: ExecutiveAggregator,
    private readonly pdfGenerator: PdfGeneratorService,
    private readonly excelGenerator: ExcelGeneratorService,
  ) {
    const region = configService.get<string>('aws.region', 'us-east-1');
    const accessKeyId = configService.get<string | undefined>('aws.accessKeyId');
    const secretAccessKey = configService.get<string | undefined>(
      'aws.secretAccessKey',
    );
    const endpoint = configService.get<string | undefined>('aws.s3Endpoint');
    const forcePathStyle = configService.get<boolean>(
      'aws.s3ForcePathStyle',
      false,
    );

    this.s3Client = new S3Client({
      region,
      ...(endpoint ? { endpoint, forcePathStyle } : {}),
      ...(accessKeyId && secretAccessKey
        ? { credentials: { accessKeyId, secretAccessKey } }
        : {}),
    });

    this.bucketName = configService.getOrThrow<string>('aws.s3BucketName');
    this.presignedUrlExpiry = configService.get<number>(
      'aws.s3PresignedUrlExpiry',
      3600,
    );
  }

  /**
   * Generate a new report. Creates a GENERATING record, then aggregates data
   * and produces the output file asynchronously (fire-and-forget). Callers
   * poll GET /reports/:id for COMPLETED.
   */
  async generateReport(
    tenantId: string,
    dto: CreateReportDto,
    generatedById: string,
  ): Promise<{
    id: string;
    name: string;
    type: ReportType;
    format: ReportFormat;
    status: ReportStatus;
    message: string;
  }> {
    const name = dto.title?.trim() || REPORT_TYPE_TITLES[dto.type];
    const reportId = uuidv4();
    const s3Key = `reports/${tenantId}/${new Date().getFullYear()}/${reportId}.${FORMAT_EXTENSIONS[dto.format]}`;

    const report = await this.prisma.report.create({
      data: {
        id: reportId,
        name,
        type: dto.type,
        format: dto.format,
        status: ReportStatus.GENERATING,
        parameters: (dto.parameters ?? {}) as Prisma.InputJsonValue,
        file_url: s3Key,
        tenant_id: tenantId,
        generated_by: generatedById,
      },
    });

    // Fire-and-forget: generation continues after the request returns.
    this.processReportGeneration(
      report.id,
      tenantId,
      dto,
      name,
      s3Key,
      generatedById,
    ).catch((error: any) => {
      this.logger.error(
        `Report generation failed for ${report.id}: ${error?.message}`,
        error?.stack,
      );
    });

    return {
      id: report.id,
      name: report.name,
      type: report.type as ReportType,
      format: report.format as ReportFormat,
      status: report.status as ReportStatus,
      message: 'Report generation started. Poll GET /reports/:id for status.',
    };
  }

  /**
   * List reports for a tenant with pagination and filtering.
   */
  async listReports(
    tenantId: string,
    query: ReportQueryDto,
  ): Promise<PaginatedResponseDto<any>> {
    const where: Prisma.ReportWhereInput = {
      tenant_id: tenantId,
      deleted_at: null,
    };

    if (query.type) where.type = query.type;
    if (query.format) where.format = query.format;
    if (query.status) where.status = query.status;
    if (query.createdById) where.generated_by = query.createdById;
    if (query.search) {
      where.name = { contains: query.search, mode: 'insensitive' };
    }

    const orderBy = this.buildOrderBy(query.orderBy);

    const [rows, total] = await Promise.all([
      this.prisma.report.findMany({
        where,
        skip: query.skip,
        take: query.limit,
        orderBy,
      }),
      this.prisma.report.count({ where }),
    ]);

    const data = await Promise.all(
      rows.map((r) => this.serializeReport(r as ReportRecord)),
    );

    return PaginatedResponseDto.of(data, total, query);
  }

  /**
   * Get a single report's metadata.
   */
  async getReport(tenantId: string, reportId: string) {
    const report = await this.prisma.report.findFirst({
      where: { id: reportId, tenant_id: tenantId, deleted_at: null },
    });

    if (!report) {
      throw new NotFoundException(`Report ${reportId} not found`);
    }

    return this.serializeReport(report as ReportRecord);
  }

  /**
   * Soft-delete a report. We flip `deleted_at` instead of using a DELETED
   * status because the enum doesn't have one.
   */
  async deleteReport(
    tenantId: string,
    reportId: string,
  ): Promise<{ message: string }> {
    const existing = await this.prisma.report.findFirst({
      where: { id: reportId, tenant_id: tenantId, deleted_at: null },
      select: { id: true },
    });

    if (!existing) {
      throw new NotFoundException(`Report ${reportId} not found`);
    }

    await this.prisma.report.update({
      where: { id: existing.id },
      data: { deleted_at: new Date() },
    });

    this.logger.log(`Report ${reportId} soft-deleted for tenant ${tenantId}`);
    return { message: `Report ${reportId} deleted successfully` };
  }

  /**
   * Generate a pre-signed download URL for the report file. Uses the
   * optional AWS_S3_PUBLIC_ENDPOINT for browser-reachable MinIO hosts.
   */
  async getDownloadUrl(
    tenantId: string,
    reportId: string,
  ): Promise<{
    url: string;
    expiresAt: string;
    contentType: string;
    fileName: string;
  }> {
    const report = await this.prisma.report.findFirst({
      where: { id: reportId, tenant_id: tenantId, deleted_at: null },
    });

    if (!report) {
      throw new NotFoundException(`Report ${reportId} not found`);
    }

    if (report.status !== ReportStatus.COMPLETED) {
      throw new BadRequestException(
        `Report is not ready for download. Current status: ${report.status}`,
      );
    }
    if (!report.file_url) {
      throw new BadRequestException('Report has no stored file');
    }

    const format = report.format as ReportFormat;
    const fileName = `${this.sanitizeFileName(report.name)}.${FORMAT_EXTENSIONS[format]}`;

    const command = new GetObjectCommand({
      Bucket: this.bucketName,
      Key: report.file_url,
      ResponseContentDisposition: `attachment; filename="${fileName}"`,
      ResponseContentType: FORMAT_CONTENT_TYPES[format],
    });

    const signed = await getSignedUrl(this.s3Client, command, {
      expiresIn: this.presignedUrlExpiry,
    });

    const url = this.rewriteEndpoint(signed);

    const expiresAt = new Date(
      Date.now() + this.presignedUrlExpiry * 1000,
    ).toISOString();

    return {
      url,
      expiresAt,
      contentType: FORMAT_CONTENT_TYPES[format],
      fileName,
    };
  }

  // ---------------------------------------------------------------------------
  // Private helpers
  // ---------------------------------------------------------------------------

  private async processReportGeneration(
    reportId: string,
    tenantId: string,
    dto: CreateReportDto,
    name: string,
    s3Key: string,
    generatedById: string,
  ): Promise<void> {
    try {
      const data = await this.aggregateData(tenantId, dto.type, dto.parameters);

      const [generatorUser, tenant] = await Promise.all([
        this.prisma.user
          .findUnique({
            where: { id: generatedById },
            select: { first_name: true, last_name: true },
          })
          .catch(() => null),
        this.prisma.tenant
          .findUnique({ where: { id: tenantId }, select: { name: true } })
          .catch(() => null),
      ]);

      const generatedBy = generatorUser
        ? `${generatorUser.first_name ?? ''} ${generatorUser.last_name ?? ''}`.trim() ||
          'System'
        : 'System';
      const tenantName = tenant?.name ?? 'Organization';

      const buffer = await this.generateFileBuffer(dto.format, {
        title: name,
        reportType: dto.type,
        tenantName,
        generatedBy,
        data,
      });

      await this.s3Client.send(
        new PutObjectCommand({
          Bucket: this.bucketName,
          Key: s3Key,
          Body: buffer,
          ContentType: FORMAT_CONTENT_TYPES[dto.format],
          Metadata: {
            tenantId,
            reportId,
            reportType: dto.type,
            generatedById,
          },
        }),
      );

      await this.prisma.report.update({
        where: { id: reportId },
        data: {
          status: ReportStatus.COMPLETED,
          file_size: BigInt(buffer.length),
          generated_at: new Date(),
        },
      });

      this.logger.log(
        `Report ${reportId} generated successfully (${buffer.length} bytes)`,
      );
    } catch (error: any) {
      this.logger.error(
        `Failed to generate report ${reportId}: ${error?.message}`,
        error?.stack,
      );

      await this.prisma.report
        .update({
          where: { id: reportId },
          data: { status: ReportStatus.FAILED },
        })
        .catch((updateErr: any) => {
          this.logger.error(
            `Failed to mark report as FAILED: ${updateErr?.message}`,
          );
        });
    }
  }

  private async aggregateData(
    tenantId: string,
    type: ReportType,
    parameters?: any,
  ): Promise<any> {
    switch (type) {
      case ReportType.COMPLIANCE_POSTURE:
        return this.complianceAggregator.aggregate(tenantId, parameters);
      case ReportType.RISK_REGISTER:
        return this.riskAggregator.aggregate(tenantId, parameters);
      case ReportType.AUDIT_SUMMARY:
        return this.auditSummaryAggregator.aggregate(tenantId, parameters);
      case ReportType.EVIDENCE_STATUS:
        return this.evidenceStatusAggregator.aggregate(tenantId, parameters);
      case ReportType.VENDOR_RISK:
        return this.vendorRiskAggregator.aggregate(tenantId, parameters);
      case ReportType.EXECUTIVE_DASHBOARD:
        return this.executiveAggregator.aggregate(tenantId, parameters);
      default:
        throw new BadRequestException(`Unsupported report type: ${type}`);
    }
  }

  private async generateFileBuffer(
    format: ReportFormat,
    options: {
      title: string;
      reportType: ReportType;
      tenantName: string;
      generatedBy: string;
      data: any;
    },
  ): Promise<Buffer> {
    switch (format) {
      case ReportFormat.PDF:
        return this.pdfGenerator.generate(options);
      case ReportFormat.XLSX:
        return this.excelGenerator.generate(options);
      case ReportFormat.CSV:
        return this.generateCsvBuffer(options);
      default:
        throw new BadRequestException(`Unsupported format: ${format}`);
    }
  }

  /**
   * Minimal CSV fallback — flattens the top-level `data` object into
   * key,value rows plus a metadata header. Complex reports should prefer
   * PDF or XLSX which have tailored formatters.
   */
  private generateCsvBuffer(options: {
    title: string;
    reportType: ReportType;
    tenantName: string;
    generatedBy: string;
    data: any;
  }): Buffer {
    const rows: string[] = [];
    const csvEscape = (v: unknown): string => {
      if (v === null || v === undefined) return '';
      const s = typeof v === 'string' ? v : JSON.stringify(v);
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    rows.push(`Report,${csvEscape(options.title)}`);
    rows.push(`Type,${csvEscape(options.reportType)}`);
    rows.push(`Organization,${csvEscape(options.tenantName)}`);
    rows.push(`Generated By,${csvEscape(options.generatedBy)}`);
    rows.push(`Generated At,${csvEscape(new Date().toISOString())}`);
    rows.push('');
    rows.push('Key,Value');
    for (const [k, v] of Object.entries(options.data ?? {})) {
      rows.push(`${csvEscape(k)},${csvEscape(v)}`);
    }
    return Buffer.from(rows.join('\n'), 'utf-8');
  }

  private buildOrderBy(raw: unknown): Prisma.ReportOrderByWithRelationInput {
    if (!raw || typeof raw !== 'object') {
      return { created_at: 'desc' };
    }
    const entries = Object.entries(raw as Record<string, 'asc' | 'desc'>);
    if (entries.length === 0) return { created_at: 'desc' };
    const [alias, dir] = entries[0];
    const field = REPORT_SORT_FIELD_MAP[alias] ?? 'created_at';
    const direction: 'asc' | 'desc' = dir === 'asc' ? 'asc' : 'desc';
    return { [field]: direction } as Prisma.ReportOrderByWithRelationInput;
  }

  private async serializeReport(r: ReportRecord) {
    // Look up generator name lazily — we don't have a User relation on the
    // Prisma model, so query it on-demand. Cheap for small pages.
    let generatedByName: string | null = null;
    try {
      const user = await this.prisma.user.findUnique({
        where: { id: r.generated_by },
        select: { id: true, first_name: true, last_name: true, email: true },
      });
      if (user) {
        generatedByName =
          `${user.first_name ?? ''} ${user.last_name ?? ''}`.trim() ||
          user.email;
      }
    } catch {
      // swallow — best-effort metadata
    }

    return {
      id: r.id,
      name: r.name,
      title: r.name, // backwards-compat alias for FE expecting `title`
      type: r.type,
      format: r.format,
      status: r.status,
      parameters: r.parameters ?? {},
      fileUrl: r.file_url,
      fileSize: r.file_size !== null ? Number(r.file_size) : null,
      generatedById: r.generated_by,
      generatedByName,
      generatedAt: r.generated_at?.toISOString() ?? null,
      createdAt: r.created_at.toISOString(),
      updatedAt: r.updated_at.toISOString(),
    };
  }

  /**
   * When running MinIO locally, the SDK signs URLs against an internal
   * hostname (e.g. `minio:9000`). If AWS_S3_PUBLIC_ENDPOINT is set we
   * swap the host so the browser can reach the file.
   */
  private rewriteEndpoint(signedUrl: string): string {
    const publicEndpoint = this.configService.get<string | undefined>(
      'aws.s3PublicEndpoint',
    );
    const endpoint = this.configService.get<string | undefined>(
      'aws.s3Endpoint',
    );
    if (!publicEndpoint || !endpoint || publicEndpoint === endpoint) {
      return signedUrl;
    }
    try {
      const signed = new URL(signedUrl);
      const internal = new URL(endpoint);
      if (signed.host !== internal.host) return signedUrl;
      const pub = new URL(publicEndpoint);
      signed.protocol = pub.protocol;
      signed.host = pub.host;
      return signed.toString();
    } catch {
      return signedUrl;
    }
  }

  private sanitizeFileName(name: string): string {
    return name
      .replace(/[^a-zA-Z0-9\s-_]/g, '')
      .replace(/\s+/g, '_')
      .slice(0, 100);
  }
}
