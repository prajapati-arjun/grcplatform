// ============================================================
// Secureline GRC — Shared Zod Validators
// All schemas used for request validation on both the API
// and the frontend are defined here to keep rules in sync.
// ============================================================

import { z } from 'zod';
import {
  AutomationLevel,
  ControlStatus,
  RiskStatus,
  TreatmentStatus,
  AuditType,
  FindingSeverity,
  FindingStatus,
  ExceptionType,
  ExceptionStatus,
  Classification,
  SourceType,
  MappingStrength,
  Priority,
  EvidenceRequestStatus,
} from '@grc/types';

// ============================================================
// SHARED PRIMITIVES
// ============================================================

/** UUID v4 string */
const uuidSchema = z
  .string()
  .uuid({ message: 'Must be a valid UUID' });

/** Non-empty trimmed string */
const nonEmptyString = (max = 255) =>
  z.string().trim().min(1, 'Field is required').max(max);

/** Optional trimmed string, coerced to null when empty */
const optionalText = (max = 2000) =>
  z.string().trim().max(max).optional().nullable();

/** Future date — must be strictly after now */
const futureDate = z.coerce.date().refine(
  (d) => d > new Date(),
  { message: 'Date must be in the future' },
);

// ============================================================
// PAGINATION
// ============================================================

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  sort_by: z.string().optional(),
  sort_dir: z.enum(['asc', 'desc']).optional().default('asc'),
  search: z.string().trim().max(200).optional(),
});

export type PaginationInput = z.infer<typeof paginationSchema>;

// ============================================================
// AUTH
// ============================================================

export const loginSchema = z.object({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email({ message: 'A valid email address is required' }),
  password: z
    .string()
    .min(12, 'Password must be at least 12 characters')
    .max(128, 'Password must not exceed 128 characters'),
  tenant_slug: z.string().trim().min(1).max(63).optional(),
  totp_code: z
    .string()
    .regex(/^\d{6}$/, 'TOTP code must be exactly 6 digits')
    .optional(),
});

export type LoginInput = z.infer<typeof loginSchema>;

// ============================================================
// CONTROLS
// ============================================================

const controlBaseSchema = z.object({
  title: nonEmptyString(255),
  description: optionalText(5000),
  category: nonEmptyString(100),
  objective_id: uuidSchema.optional().nullable(),
  owner_user_id: uuidSchema,
  approver_user_id: uuidSchema,
  automation_level: z.nativeEnum(AutomationLevel).default(AutomationLevel.MANUAL),
  frequency: z
    .string()
    .trim()
    .min(1, 'Frequency is required')
    .max(50, 'Frequency must be at most 50 characters'),
  metadata: z.record(z.unknown()).optional().default({}),
});

export const createControlSchema = controlBaseSchema
  .extend({
    code: nonEmptyString(50),
    status: z.nativeEnum(ControlStatus).default(ControlStatus.DRAFT),
  })
  .refine(
    (data) => data.owner_user_id !== data.approver_user_id,
    {
      message: 'Control owner and approver must be different users (segregation of duties)',
      path: ['approver_user_id'],
    },
  );

export const updateControlSchema = controlBaseSchema
  .partial()
  .extend({
    status: z.nativeEnum(ControlStatus).optional(),
    health_score: z.number().min(0).max(100).optional().nullable(),
  })
  .refine(
    (data) =>
      !(data.owner_user_id && data.approver_user_id && data.owner_user_id === data.approver_user_id),
    {
      message: 'Control owner and approver must be different users (segregation of duties)',
      path: ['approver_user_id'],
    },
  );

export type CreateControlInput = z.infer<typeof createControlSchema>;
export type UpdateControlInput = z.infer<typeof updateControlSchema>;

// ============================================================
// RISKS
// ============================================================

const impactLikelihoodRange = z.number().int().min(1).max(5);

const riskBaseSchema = z.object({
  title: nonEmptyString(255),
  description: optionalText(5000),
  category: nonEmptyString(100),
  risk_source: optionalText(500),
  inherent_impact: impactLikelihoodRange,
  inherent_likelihood: impactLikelihoodRange,
  residual_impact: impactLikelihoodRange,
  residual_likelihood: impactLikelihoodRange,
  treatment_plan: optionalText(5000),
  treatment_status: z.nativeEnum(TreatmentStatus).default(TreatmentStatus.NOT_STARTED),
  owner_user_id: uuidSchema,
  business_unit_id: uuidSchema.optional().nullable(),
  metadata: z.record(z.unknown()).optional().default({}),
});

export const createRiskSchema = riskBaseSchema.extend({
  code: nonEmptyString(50),
  status: z.nativeEnum(RiskStatus).default(RiskStatus.OPEN),
});

export const updateRiskSchema = riskBaseSchema
  .partial()
  .extend({
    status: z.nativeEnum(RiskStatus).optional(),
  });

export type CreateRiskInput = z.infer<typeof createRiskSchema>;
export type UpdateRiskInput = z.infer<typeof updateRiskSchema>;

// ============================================================
// AUDITS
// ============================================================

export const createAuditSchema = z
  .object({
    code: nonEmptyString(50),
    title: nonEmptyString(255),
    audit_type: z.nativeEnum(AuditType),
    description: optionalText(5000),
    start_date: z.coerce.date().optional().nullable(),
    end_date: z.coerce.date().optional().nullable(),
    lead_auditor_id: uuidSchema,
    business_unit_id: uuidSchema.optional().nullable(),
    metadata: z.record(z.unknown()).optional().default({}),
  })
  .refine(
    (data) =>
      !(data.start_date && data.end_date && data.end_date <= data.start_date),
    {
      message: 'End date must be after start date',
      path: ['end_date'],
    },
  );

export type CreateAuditInput = z.infer<typeof createAuditSchema>;

// ============================================================
// FINDINGS
// ============================================================

export const createFindingSchema = z
  .object({
    audit_id: uuidSchema.optional().nullable(),
    control_id: uuidSchema.optional().nullable(),
    risk_id: uuidSchema.optional().nullable(),
    title: nonEmptyString(255),
    description: optionalText(5000),
    severity: z.nativeEnum(FindingSeverity),
    status: z.nativeEnum(FindingStatus).default(FindingStatus.OPEN),
    root_cause: optionalText(5000),
    owner_user_id: uuidSchema,
    due_date: z.coerce.date().optional().nullable(),
    retest_date: z.coerce.date().optional().nullable(),
  })
  .refine(
    (data) => data.audit_id ?? data.control_id ?? data.risk_id,
    {
      message: 'A finding must be linked to at least one of: audit, control, or risk',
      path: ['audit_id'],
    },
  );

export type CreateFindingInput = z.infer<typeof createFindingSchema>;

// ============================================================
// EVIDENCE UPLOAD
// ============================================================

export const evidenceUploadSchema = z.object({
  name: nonEmptyString(255),
  description: optionalText(2000),
  classification: z.nativeEnum(Classification).default(Classification.INTERNAL),
  source_type: z.nativeEnum(SourceType).default(SourceType.MANUAL_UPLOAD),
  mime_type: z
    .string()
    .trim()
    .min(1, 'MIME type is required')
    .regex(/^[\w-]+\/[\w.+\-]+$/, 'Invalid MIME type format'),
  file_size: z.number().int().positive().max(500 * 1024 * 1024, 'File size must not exceed 500 MB'),
  hash_sha256: z
    .string()
    .trim()
    .regex(/^[a-f0-9]{64}$/i, 'hash_sha256 must be a valid 64-character hex SHA-256 digest'),
  valid_from: z.coerce.date().optional().nullable(),
  valid_until: z.coerce.date().optional().nullable(),
  metadata: z.record(z.unknown()).optional().default({}),
  control_id: uuidSchema.optional().nullable(),
  audit_request_id: uuidSchema.optional().nullable(),
  change_note: optionalText(500),
});

export type EvidenceUploadInput = z.infer<typeof evidenceUploadSchema>;

// ============================================================
// EVIDENCE REQUEST
// ============================================================

export const createEvidenceRequestSchema = z.object({
  title: nonEmptyString(255),
  description: optionalText(2000),
  assignee_id: uuidSchema,
  control_id: uuidSchema.optional().nullable(),
  audit_request_id: uuidSchema.optional().nullable(),
  due_date: futureDate,
  status: z.nativeEnum(EvidenceRequestStatus).default(EvidenceRequestStatus.OPEN),
});

export type CreateEvidenceRequestInput = z.infer<typeof createEvidenceRequestSchema>;

// ============================================================
// EXCEPTIONS
// ============================================================

export const createExceptionSchema = z
  .object({
    title: nonEmptyString(255),
    description: optionalText(5000),
    exception_type: z.nativeEnum(ExceptionType),
    control_id: uuidSchema.optional().nullable(),
    requirement_id: uuidSchema.optional().nullable(),
    justification: z
      .string()
      .trim()
      .min(50, 'Justification must be at least 50 characters for audit trail purposes')
      .max(5000),
    compensating_control: optionalText(2000),
    risk_impact: optionalText(2000),
    status: z.nativeEnum(ExceptionStatus).default(ExceptionStatus.REQUESTED),
    valid_from: z.coerce.date(),
    valid_until: futureDate,
  })
  .refine(
    (data) => data.control_id ?? data.requirement_id,
    {
      message: 'Exception must reference at least one control or requirement',
      path: ['control_id'],
    },
  )
  .refine(
    (data) => data.valid_until > data.valid_from,
    {
      message: 'valid_until must be after valid_from',
      path: ['valid_until'],
    },
  );

export type CreateExceptionInput = z.infer<typeof createExceptionSchema>;

// ============================================================
// REQUIREMENT MAPPING
// ============================================================

export const createRequirementMappingSchema = z.object({
  requirement_id: uuidSchema,
  control_id: uuidSchema,
  mapping_strength: z.nativeEnum(MappingStrength).default(MappingStrength.FULL),
  rationale: optionalText(2000),
});

export type CreateRequirementMappingInput = z.infer<typeof createRequirementMappingSchema>;

// ============================================================
// AUDIT REQUEST
// ============================================================

export const createAuditRequestSchema = z.object({
  audit_id: uuidSchema,
  title: nonEmptyString(255),
  description: optionalText(5000),
  due_date: z.coerce.date().optional().nullable(),
  assignee_id: uuidSchema,
  control_id: uuidSchema.optional().nullable(),
  priority: z.nativeEnum(Priority).default(Priority.MEDIUM),
  notes: optionalText(2000),
});

export type CreateAuditRequestInput = z.infer<typeof createAuditRequestSchema>;
