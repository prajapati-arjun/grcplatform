import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { v4 as uuidv4 } from 'uuid';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import {
  RequestUploadUrlDto,
  CompleteUploadDto,
  EvidenceStatus,
  EvidenceClassification,
} from './dto/create-evidence.dto';
import { ReviewEvidenceDto } from './dto/review-evidence.dto';
import { LinkEvidenceDto } from './dto/link-evidence.dto';
import {
  PaginationQueryDto,
  PaginatedResponseDto,
} from '../../common/dto/pagination.dto';
import { normalizeEnumFilter } from '../../common/utils/enum-filter';

const REVIEW_STATUS_ALIASES: Record<string, string> = {
  COLLECTED: 'PENDING',
  PENDING_REVIEW: 'PENDING',
  UNDER_REVIEW: 'PENDING',
};
const VALID_REVIEW_STATUSES = new Set(['PENDING', 'APPROVED', 'REJECTED', 'EXPIRED']);

/**
 * Allowed MIME types for evidence uploads. Kept deliberately narrow because
 * anything persisted here becomes audit-visible — we don't want executables
 * or html that could XSS a reviewer when rendered.
 */
const ALLOWED_CONTENT_TYPES = new Set([
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'text/plain',
  'text/csv',
  'image/png',
  'image/jpeg',
  'image/gif',
  'image/webp',
  'application/zip',
  'application/json',
]);

const MAX_FILE_SIZE_BYTES = 100 * 1024 * 1024; // 100 MiB

/**
 * SHA-256 hex digest = 64 lowercase hex chars. Anything else is either a
 * typo, an MD5 (32 chars), or a base64 digest — reject at the boundary
 * rather than persisting a malformed hash that breaks chain-of-custody
 * verification later.
 */
const SHA256_HEX_PATTERN = /^[a-f0-9]{64}$/;

/**
 * PaginationQueryDto emits camelCase sort keys. Schema uses snake_case —
 * translate here so the client can stay ignorant of DB column names.
 */
const EVIDENCE_SORT_FIELD_MAP: Record<string, string> = {
  createdAt: 'created_at',
  updatedAt: 'updated_at',
  reviewedAt: 'reviewed_at',
  validFrom: 'valid_from',
  validUntil: 'valid_until',
  reviewStatus: 'review_status',
  fileSize: 'file_size',
  name: 'name',
};

type EvidenceOrderBy = Prisma.EvidenceItemOrderByWithRelationInput;

function normalizeOrderBy(raw: unknown): EvidenceOrderBy | EvidenceOrderBy[] | undefined {
  if (!raw) return { created_at: 'desc' };
  const normalize = (entry: Record<string, 'asc' | 'desc'>): EvidenceOrderBy => {
    const out: Record<string, 'asc' | 'desc'> = {};
    for (const [k, v] of Object.entries(entry)) {
      const mapped = EVIDENCE_SORT_FIELD_MAP[k] ?? k;
      out[mapped] = v;
    }
    return out as EvidenceOrderBy;
  };
  if (Array.isArray(raw)) {
    return raw.map((e) => normalize(e as Record<string, 'asc' | 'desc'>));
  }
  return normalize(raw as Record<string, 'asc' | 'desc'>);
}

/**
 * BigInt ↔ JSON safety. Prisma returns BigInt for `file_size`, but JSON.stringify
 * blows up on it. Coerce to Number at the service boundary — 100 MiB fits in
 * a JS safe integer with plenty of room.
 */
function bigintToNumber(v: unknown): number {
  if (typeof v === 'number') return v;
  if (typeof v === 'bigint') return Number(v);
  if (v === null || v === undefined) return 0;
  return Number(v);
}

/**
 * Serialize an EvidenceItem for the wire. Pulls BigInt → number and wraps
 * nested relations in the shape the UI expects. Centralising this here means
 * every endpoint returns the same shape — no drift between list and detail.
 */
function serializeEvidence(e: any) {
  if (!e) return e;
  return {
    ...e,
    file_size: bigintToNumber(e.file_size),
    versions: Array.isArray(e.versions)
      ? e.versions.map((v: any) => ({ ...v, file_size: bigintToNumber(v.file_size) }))
      : e.versions,
  };
}

@Injectable()
export class EvidenceService {
  private readonly logger = new Logger(EvidenceService.name);
  private readonly s3Client: S3Client;
  private readonly bucketName: string;
  private readonly presignedUrlExpiry: number;

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
  ) {
    const region = configService.get<string>('aws.region', 'us-east-1');
    const accessKeyId = configService.get<string | undefined>('aws.accessKeyId');
    const secretAccessKey = configService.get<string | undefined>('aws.secretAccessKey');
    const endpoint = configService.get<string | undefined>('aws.s3Endpoint');
    const forcePathStyle = configService.get<boolean>('aws.s3ForcePathStyle', false);

    this.s3Client = new S3Client({
      region,
      // MinIO and other S3-compatible services need an explicit endpoint.
      // When endpoint is undefined (production AWS), the SDK picks the
      // regional endpoint automatically.
      ...(endpoint ? { endpoint, forcePathStyle } : {}),
      ...(accessKeyId && secretAccessKey
        ? { credentials: { accessKeyId, secretAccessKey } }
        : {}),
    });

    this.bucketName = configService.getOrThrow<string>('aws.s3BucketName');
    this.presignedUrlExpiry = configService.get<number>('aws.s3PresignedUrlExpiry', 3600);

    if (endpoint) {
      this.logger.log(
        `S3 client configured for custom endpoint ${endpoint} (forcePathStyle=${forcePathStyle})`,
      );
    }
  }

  // --------------------------------------------------------------------------
  // LIST / READ
  // --------------------------------------------------------------------------

  async findAll(
    tenantId: string,
    query: PaginationQueryDto,
    filters: { status?: string; controlId?: string; auditRequestId?: string },
  ): Promise<PaginatedResponseDto<any>> {
    const { skip, limit = 20, orderBy, search } = query;

    const where: Prisma.EvidenceItemWhereInput = {
      tenant_id: tenantId,
      deleted_at: null,
    };
    if (search) {
      where.OR = [
        { name: { contains: search, mode: 'insensitive' } },
        { description: { contains: search, mode: 'insensitive' } },
      ];
    }
    const statusFilter = normalizeEnumFilter(filters.status, REVIEW_STATUS_ALIASES, VALID_REVIEW_STATUSES);
    if (statusFilter !== undefined) (where as any).review_status = statusFilter;

    // Filter by linked control/audit-request via the polymorphic evidence_links
    // table — that's where cross-entity relationships now live.
    if (filters.controlId || filters.auditRequestId) {
      where.links = {
        some: {
          ...(filters.controlId
            ? { entity_type: 'CONTROL', entity_id: filters.controlId }
            : {}),
          ...(filters.auditRequestId
            ? { entity_type: 'AUDIT_REQUEST', entity_id: filters.auditRequestId }
            : {}),
        },
      };
    }

    const [rows, total] = await Promise.all([
      this.prisma.evidenceItem.findMany({
        where,
        skip,
        take: limit,
        orderBy: normalizeOrderBy(orderBy),
        include: {
          uploaded_by: {
            select: { id: true, first_name: true, last_name: true, email: true },
          },
          reviewed_by: {
            select: { id: true, first_name: true, last_name: true },
          },
          _count: { select: { links: true, versions: true } },
        },
      }),
      this.prisma.evidenceItem.count({ where }),
    ]);

    return PaginatedResponseDto.of(rows.map(serializeEvidence), total, query);
  }

  async findOne(id: string, tenantId: string): Promise<any> {
    const evidence = await this.prisma.evidenceItem.findFirst({
      where: { id, tenant_id: tenantId, deleted_at: null },
      include: {
        uploaded_by: {
          select: { id: true, first_name: true, last_name: true, email: true },
        },
        reviewed_by: {
          select: { id: true, first_name: true, last_name: true },
        },
        versions: { orderBy: { version_number: 'desc' } },
        links: { orderBy: { created_at: 'desc' } },
      },
    });

    if (!evidence) throw new NotFoundException(`Evidence ${id} not found`);
    return serializeEvidence(evidence);
  }

  // --------------------------------------------------------------------------
  // UPLOAD LIFECYCLE
  // --------------------------------------------------------------------------

  async requestUploadUrl(
    tenantId: string,
    dto: RequestUploadUrlDto,
    uploadedById: string,
  ): Promise<{ uploadUrl: string; s3Key: string; expiresAt: string }> {
    if (!ALLOWED_CONTENT_TYPES.has(dto.contentType)) {
      throw new BadRequestException(
        `File type "${dto.contentType}" is not allowed. Allowed types: ${[...ALLOWED_CONTENT_TYPES].join(', ')}`,
      );
    }

    if (dto.fileSize && dto.fileSize > MAX_FILE_SIZE_BYTES) {
      throw new BadRequestException(
        `File size exceeds the maximum allowed size of ${MAX_FILE_SIZE_BYTES / 1024 / 1024}MB`,
      );
    }

    // Namespaced per-tenant key — prevents any possibility of cross-tenant
    // enumeration even if bucket-level IAM were misconfigured.
    const fileExtension = dto.fileName.split('.').pop()?.toLowerCase() ?? 'bin';
    const year = new Date().getFullYear();
    const s3Key = `evidence/${tenantId}/${year}/${uuidv4()}.${fileExtension}`;

    const command = new PutObjectCommand({
      Bucket: this.bucketName,
      Key: s3Key,
      ContentType: dto.contentType,
      Metadata: {
        // S3 metadata headers must be ASCII-safe — encode the original name.
        tenantid: tenantId,
        uploadedbyid: uploadedById,
        originalname: encodeURIComponent(dto.fileName),
      },
    });

    const uploadUrl = await getSignedUrl(this.s3Client, command, {
      expiresIn: this.presignedUrlExpiry,
    });

    const expiresAt = new Date(Date.now() + this.presignedUrlExpiry * 1000).toISOString();

    this.logger.log(
      `Upload URL generated for key=${s3Key} user=${uploadedById} tenant=${tenantId}`,
    );

    return { uploadUrl, s3Key, expiresAt };
  }

  async completeUpload(
    tenantId: string,
    dto: CompleteUploadDto,
    uploadedById: string,
  ): Promise<any> {
    // Guard: the object must actually exist on S3 before we persist a record
    // pointing at it. Prevents "ghost" evidence rows when an upload failed.
    let head;
    try {
      head = await this.s3Client.send(
        new HeadObjectCommand({ Bucket: this.bucketName, Key: dto.s3Key }),
      );
    } catch {
      throw new BadRequestException(
        'File not found in storage. Please complete the upload before calling this endpoint.',
      );
    }

    // Enforce the tenant prefix — belt & braces, since the s3Key came from
    // the client and a malicious payload could reference another tenant's key.
    if (!dto.s3Key.startsWith(`evidence/${tenantId}/`)) {
      throw new BadRequestException('s3Key is not scoped to your tenant');
    }

    // Prefer S3's actual ContentLength over the client-reported size — clients
    // lie; S3 doesn't.
    const serverReportedSize = Number(head.ContentLength ?? 0);
    const fileSize = serverReportedSize > 0 ? serverReportedSize : dto.fileSize;

    // Reject over-size uploads that slipped past the pre-signed URL's client
    // check (S3 does NOT enforce size on PUT by default).
    if (fileSize > MAX_FILE_SIZE_BYTES) {
      throw new BadRequestException(
        `Uploaded file is ${Math.round(fileSize / 1024 / 1024)}MB which exceeds the ${MAX_FILE_SIZE_BYTES / 1024 / 1024}MB limit.`,
      );
    }

    // SHA-256 is mandatory — it's the chain-of-custody anchor for every piece
    // of evidence. The frontend must compute and send it; we never fall back
    // to S3's ETag (MD5, or multipart composite) because auditors require a
    // cryptographically sound, re-verifiable digest.
    const providedHash = dto.hashSha256?.toLowerCase().trim();
    if (!providedHash || !SHA256_HEX_PATTERN.test(providedHash)) {
      throw new BadRequestException(
        'hashSha256 is required and must be a 64-character lowercase hex SHA-256 digest. ' +
          'Compute it client-side before calling /evidence/complete-upload.',
      );
    }
    const hashSha256 = providedHash;

    const evidence = await this.prisma.evidenceItem.create({
      data: {
        tenant_id: tenantId,
        name: dto.title,
        description: dto.description,
        source_type: 'MANUAL_UPLOAD',
        object_key: dto.s3Key,
        mime_type: dto.contentType,
        file_size: BigInt(fileSize),
        hash_sha256: hashSha256,
        classification: (dto.classification ?? EvidenceClassification.INTERNAL) as any,
        review_status: 'PENDING',
        uploaded_by_id: uploadedById,
        valid_until: dto.validUntil ? new Date(dto.validUntil) : null,
        metadata: {},
      },
      include: {
        uploaded_by: {
          select: { id: true, first_name: true, last_name: true, email: true },
        },
      },
    });

    // If the caller passed a controlId / auditRequestId, auto-create the link
    // rows. Saves a round-trip and matches the UI's upload-then-link pattern.
    if (dto.controlId || dto.auditRequestId) {
      await this.prisma.evidenceLink.createMany({
        data: [
          ...(dto.controlId
            ? [
                {
                  tenant_id: tenantId,
                  evidence_item_id: evidence.id,
                  entity_type: 'CONTROL',
                  entity_id: dto.controlId,
                  created_by: uploadedById,
                },
              ]
            : []),
          ...(dto.auditRequestId
            ? [
                {
                  tenant_id: tenantId,
                  evidence_item_id: evidence.id,
                  entity_type: 'AUDIT_REQUEST',
                  entity_id: dto.auditRequestId,
                  created_by: uploadedById,
                },
              ]
            : []),
        ],
        skipDuplicates: true,
      });
    }

    this.logger.log(
      `Evidence ${evidence.id} created for tenant=${tenantId} by user=${uploadedById}`,
    );
    return serializeEvidence(evidence);
  }

  // --------------------------------------------------------------------------
  // REVIEW / LINK / VERSIONS
  // --------------------------------------------------------------------------

  async review(
    id: string,
    tenantId: string,
    dto: ReviewEvidenceDto,
    reviewerId: string,
  ): Promise<any> {
    const current = await this.prisma.evidenceItem.findFirst({
      where: { id, tenant_id: tenantId, deleted_at: null },
      select: { id: true, review_status: true, uploaded_by_id: true },
    });
    if (!current) throw new NotFoundException(`Evidence ${id} not found`);

    // Segregation of duties: the reviewer cannot be the uploader. This
    // applies uniformly — even SUPER_ADMIN and GRC_ADMIN cannot approve
    // their own uploads. External auditors fail SOC 2 CC1.3 / ISO 27001
    // A.5.3 when the same user ID appears as both uploader and reviewer
    // in the activity trail.
    if (current.uploaded_by_id === reviewerId) {
      throw new ForbiddenException(
        'Segregation of duties: you cannot review evidence you uploaded. ' +
          'Ask another reviewer (GRC Admin, Compliance Manager, or Auditor) to approve or reject.',
      );
    }

    // Only pending or already-reviewed items can be re-reviewed. Expired items
    // must be re-uploaded, not re-approved.
    if (current.review_status === 'EXPIRED') {
      throw new BadRequestException(
        'Expired evidence cannot be re-reviewed. Please upload a new version.',
      );
    }

    const updated = await this.prisma.evidenceItem.update({
      where: { id },
      data: {
        review_status: dto.decision as any,
        reviewed_by_id: reviewerId,
        reviewed_at: new Date(),
        review_notes: dto.notes,
      },
      include: {
        uploaded_by: {
          select: { id: true, first_name: true, last_name: true, email: true },
        },
        reviewed_by: {
          select: { id: true, first_name: true, last_name: true },
        },
      },
    });

    this.logger.log(
      `Evidence ${id} review=${dto.decision} by user=${reviewerId} tenant=${tenantId}`,
    );
    return serializeEvidence(updated);
  }

  async link(
    id: string,
    tenantId: string,
    dto: LinkEvidenceDto,
    createdById: string,
  ): Promise<any> {
    await this.findOne(id, tenantId);

    // Idempotent: we rely on the unique combination of (tenant_id, evidence_item_id,
    // entity_type, entity_id). No explicit unique constraint exists in the
    // schema, so short-circuit duplicates here.
    const existing = await this.prisma.evidenceLink.findFirst({
      where: {
        tenant_id: tenantId,
        evidence_item_id: id,
        entity_type: dto.entityType,
        entity_id: dto.entityId,
      },
    });
    if (existing) return existing;

    const link = await this.prisma.evidenceLink.create({
      data: {
        tenant_id: tenantId,
        evidence_item_id: id,
        entity_type: dto.entityType,
        entity_id: dto.entityId,
        purpose: dto.purpose,
        created_by: createdById,
      },
    });

    this.logger.log(
      `Evidence ${id} linked to ${dto.entityType}:${dto.entityId} by user=${createdById}`,
    );
    return link;
  }

  async getVersions(id: string, tenantId: string): Promise<any[]> {
    await this.findOne(id, tenantId);

    const versions = await this.prisma.evidenceVersion.findMany({
      where: { evidence_item_id: id },
      orderBy: { version_number: 'desc' },
      include: {
        uploaded_by: {
          select: { id: true, first_name: true, last_name: true },
        },
      },
    });
    return versions.map((v) => ({ ...v, file_size: bigintToNumber(v.file_size) }));
  }

  async generateDownloadUrl(
    id: string,
    tenantId: string,
  ): Promise<{ url: string; expiresAt: string }> {
    const evidence = await this.prisma.evidenceItem.findFirst({
      where: { id, tenant_id: tenantId, deleted_at: null },
      select: { object_key: true },
    });
    if (!evidence) throw new NotFoundException(`Evidence ${id} not found`);

    const command = new GetObjectCommand({
      Bucket: this.bucketName,
      Key: evidence.object_key,
    });

    const url = await getSignedUrl(this.s3Client, command, {
      expiresIn: this.presignedUrlExpiry,
    });
    const expiresAt = new Date(Date.now() + this.presignedUrlExpiry * 1000).toISOString();

    return { url, expiresAt };
  }
}
