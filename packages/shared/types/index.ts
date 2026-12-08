// ============================================================
// Secureline GRC — Shared TypeScript Types
// Single source of truth for all cross-package interfaces.
// ============================================================

// ============================================================
// ENUMS
// ============================================================

export enum UserStatus {
  ACTIVE = 'ACTIVE',
  INACTIVE = 'INACTIVE',
  PENDING = 'PENDING',
  LOCKED = 'LOCKED',
}

export enum TenantStatus {
  ACTIVE = 'ACTIVE',
  SUSPENDED = 'SUSPENDED',
  TRIAL = 'TRIAL',
  INACTIVE = 'INACTIVE',
}

export enum ControlStatus {
  DRAFT = 'DRAFT',
  ACTIVE = 'ACTIVE',
  INACTIVE = 'INACTIVE',
  RETIRED = 'RETIRED',
  UNDER_REVIEW = 'UNDER_REVIEW',
}

export enum ControlTestStatus {
  PLANNED = 'PLANNED',
  IN_PROGRESS = 'IN_PROGRESS',
  PASSED = 'PASSED',
  FAILED = 'FAILED',
  INCONCLUSIVE = 'INCONCLUSIVE',
  CANCELLED = 'CANCELLED',
}

export enum TestType {
  DESIGN = 'DESIGN',
  OPERATING_EFFECTIVENESS = 'OPERATING_EFFECTIVENESS',
  WALKTHROUGH = 'WALKTHROUGH',
  SUBSTANTIVE = 'SUBSTANTIVE',
}

export enum AutomationLevel {
  MANUAL = 'MANUAL',
  SEMI_AUTOMATED = 'SEMI_AUTOMATED',
  FULLY_AUTOMATED = 'FULLY_AUTOMATED',
}

export enum ReviewStatus {
  PENDING = 'PENDING',
  APPROVED = 'APPROVED',
  REJECTED = 'REJECTED',
  EXPIRED = 'EXPIRED',
}

export enum RiskStatus {
  OPEN = 'OPEN',
  MITIGATED = 'MITIGATED',
  ACCEPTED = 'ACCEPTED',
  TRANSFERRED = 'TRANSFERRED',
  CLOSED = 'CLOSED',
}

export enum RiskSeverity {
  CRITICAL = 'CRITICAL',
  HIGH = 'HIGH',
  MEDIUM = 'MEDIUM',
  LOW = 'LOW',
}

export enum TreatmentStatus {
  NOT_STARTED = 'NOT_STARTED',
  IN_PROGRESS = 'IN_PROGRESS',
  COMPLETED = 'COMPLETED',
  ACCEPTED = 'ACCEPTED',
}

export enum FindingSeverity {
  CRITICAL = 'CRITICAL',
  HIGH = 'HIGH',
  MEDIUM = 'MEDIUM',
  LOW = 'LOW',
  INFORMATIONAL = 'INFORMATIONAL',
}

export enum FindingStatus {
  OPEN = 'OPEN',
  IN_REMEDIATION = 'IN_REMEDIATION',
  RESOLVED = 'RESOLVED',
  ACCEPTED = 'ACCEPTED',
  CLOSED = 'CLOSED',
  REOPENED = 'REOPENED',
}

export enum AuditStatus {
  PLANNED = 'PLANNED',
  IN_PROGRESS = 'IN_PROGRESS',
  FIELDWORK = 'FIELDWORK',
  REVIEW = 'REVIEW',
  COMPLETED = 'COMPLETED',
  CANCELLED = 'CANCELLED',
}

export enum AuditType {
  INTERNAL = 'INTERNAL',
  EXTERNAL = 'EXTERNAL',
  REGULATORY = 'REGULATORY',
  THIRD_PARTY = 'THIRD_PARTY',
  SELF_ASSESSMENT = 'SELF_ASSESSMENT',
}

export enum ExceptionStatus {
  REQUESTED = 'REQUESTED',
  UNDER_REVIEW = 'UNDER_REVIEW',
  APPROVED = 'APPROVED',
  REJECTED = 'REJECTED',
  EXPIRED = 'EXPIRED',
  REVOKED = 'REVOKED',
}

export enum ExceptionType {
  POLICY = 'POLICY',
  CONTROL = 'CONTROL',
  REGULATORY = 'REGULATORY',
  TECHNICAL = 'TECHNICAL',
}

export enum VendorTier {
  TIER_1 = 'TIER_1',
  TIER_2 = 'TIER_2',
  TIER_3 = 'TIER_3',
  TIER_4 = 'TIER_4',
}

export enum VendorStatus {
  ACTIVE = 'ACTIVE',
  INACTIVE = 'INACTIVE',
  ONBOARDING = 'ONBOARDING',
  OFFBOARDING = 'OFFBOARDING',
  SUSPENDED = 'SUSPENDED',
}

export enum MappingStrength {
  FULL = 'FULL',
  PARTIAL = 'PARTIAL',
  INDIRECT = 'INDIRECT',
}

export enum Priority {
  CRITICAL = 'CRITICAL',
  HIGH = 'HIGH',
  MEDIUM = 'MEDIUM',
  LOW = 'LOW',
}

export enum Classification {
  PUBLIC = 'PUBLIC',
  INTERNAL = 'INTERNAL',
  CONFIDENTIAL = 'CONFIDENTIAL',
  RESTRICTED = 'RESTRICTED',
}

export enum SourceType {
  MANUAL_UPLOAD = 'MANUAL_UPLOAD',
  API_INTEGRATION = 'API_INTEGRATION',
  AUTOMATED_SCAN = 'AUTOMATED_SCAN',
  EMAIL = 'EMAIL',
  SFTP = 'SFTP',
}

export enum EvidenceRequestStatus {
  OPEN = 'OPEN',
  SUBMITTED = 'SUBMITTED',
  ACCEPTED = 'ACCEPTED',
  REJECTED = 'REJECTED',
  OVERDUE = 'OVERDUE',
  CANCELLED = 'CANCELLED',
}

export enum CAPAStatus {
  OPEN = 'OPEN',
  IN_PROGRESS = 'IN_PROGRESS',
  COMPLETED = 'COMPLETED',
  OVERDUE = 'OVERDUE',
  CANCELLED = 'CANCELLED',
}

export enum NotificationType {
  CONTROL_TEST_DUE = 'CONTROL_TEST_DUE',
  RISK_REVIEW_DUE = 'RISK_REVIEW_DUE',
  AUDIT_ASSIGNED = 'AUDIT_ASSIGNED',
  FINDING_ASSIGNED = 'FINDING_ASSIGNED',
  EVIDENCE_REQUESTED = 'EVIDENCE_REQUESTED',
  EXCEPTION_REQUESTED = 'EXCEPTION_REQUESTED',
  EXCEPTION_APPROVED = 'EXCEPTION_APPROVED',
  EXCEPTION_REJECTED = 'EXCEPTION_REJECTED',
  CAPA_OVERDUE = 'CAPA_OVERDUE',
  SYSTEM = 'SYSTEM',
}

export enum Effectiveness {
  EFFECTIVE = 'EFFECTIVE',
  PARTIALLY_EFFECTIVE = 'PARTIALLY_EFFECTIVE',
  INEFFECTIVE = 'INEFFECTIVE',
  NOT_ASSESSED = 'NOT_ASSESSED',
}

export enum RiskLevel {
  CRITICAL = 'CRITICAL',
  HIGH = 'HIGH',
  MEDIUM = 'MEDIUM',
  LOW = 'LOW',
}

// ============================================================
// IDENTITY / TENANT
// ============================================================

export interface Tenant {
  id: string;
  name: string;
  slug: string;
  domain?: string | null;
  logo_url?: string | null;
  status: TenantStatus;
  settings: Record<string, unknown>;
  created_at: Date;
  updated_at: Date;
}

export interface User {
  id: string;
  external_id: string;
  email: string;
  first_name: string;
  last_name: string;
  avatar_url?: string | null;
  status: UserStatus;
  last_login_at?: Date | null;
  created_at: Date;
  updated_at: Date;
}

export interface UserTenant {
  id: string;
  user_id: string;
  tenant_id: string;
  role_id: string;
  business_unit_id?: string | null;
  is_default: boolean;
  created_at: Date;
  // Expanded relations (optional)
  user?: User;
  tenant?: Tenant;
}

export interface Role {
  id: string;
  tenant_id?: string | null;
  code: string;
  name: string;
  description?: string | null;
  permissions: string[];
  is_system: boolean;
  created_at: Date;
}

// ============================================================
// CONTROLS
// ============================================================

export interface ControlObjective {
  id: string;
  tenant_id: string;
  title: string;
  description?: string | null;
  created_at: Date;
  updated_at: Date;
}

export interface Control {
  id: string;
  tenant_id: string;
  code: string;
  title: string;
  description?: string | null;
  category: string;
  objective_id?: string | null;
  owner_user_id: string;
  approver_user_id: string;
  automation_level: AutomationLevel;
  frequency: string;
  status: ControlStatus;
  health_score?: number | null;
  last_tested_at?: Date | null;
  next_test_due_at?: Date | null;
  metadata: Record<string, unknown>;
  created_at: Date;
  updated_at: Date;
  created_by: string;
  updated_by: string;
  version: number;
  deleted_at?: Date | null;
  // Expanded relations (optional)
  owner?: User;
  approver?: User;
  objective?: ControlObjective;
}

export interface ControlTest {
  id: string;
  tenant_id: string;
  control_id: string;
  title: string;
  procedure: string;
  test_type: TestType;
  frequency: string;
  status: ControlTestStatus;
  tested_by_id?: string | null;
  tested_at?: Date | null;
  result?: string | null;
  notes?: string | null;
  created_at: Date;
  updated_at: Date;
  // Expanded relations (optional)
  control?: Control;
  tested_by?: User;
}

// ============================================================
// FRAMEWORKS / COMPLIANCE
// ============================================================

export interface Framework {
  id: string;
  code: string;
  name: string;
  version: string;
  description?: string | null;
  category: string;
  is_custom: boolean;
  created_at: Date;
  updated_at: Date;
}

export interface Requirement {
  id: string;
  framework_id: string;
  code: string;
  title: string;
  description?: string | null;
  domain: string;
  parent_id?: string | null;
  sort_order: number;
  metadata: Record<string, unknown>;
  created_at: Date;
  // Expanded relations (optional)
  framework?: Framework;
  children?: Requirement[];
}

export interface RequirementMapping {
  id: string;
  tenant_id: string;
  requirement_id: string;
  control_id: string;
  mapping_strength: MappingStrength;
  rationale?: string | null;
  created_at: Date;
  created_by: string;
  // Expanded relations (optional)
  requirement?: Requirement;
  control?: Control;
}

// ============================================================
// RISKS
// ============================================================

export interface Risk {
  id: string;
  tenant_id: string;
  code: string;
  title: string;
  description?: string | null;
  category: string;
  risk_source?: string | null;
  inherent_impact: number;
  inherent_likelihood: number;
  inherent_score: number;
  residual_impact: number;
  residual_likelihood: number;
  residual_score: number;
  treatment_plan?: string | null;
  treatment_status: TreatmentStatus;
  owner_user_id: string;
  business_unit_id?: string | null;
  status: RiskStatus;
  metadata: Record<string, unknown>;
  created_at: Date;
  updated_at: Date;
  created_by: string;
  updated_by: string;
  version: number;
  deleted_at?: Date | null;
  // Expanded relations (optional)
  owner?: User;
}

export interface RiskControlLink {
  id: string;
  tenant_id: string;
  risk_id: string;
  control_id: string;
  effectiveness: Effectiveness;
  notes?: string | null;
  created_at: Date;
  // Expanded relations (optional)
  risk?: Risk;
  control?: Control;
}

// ============================================================
// AUDITS
// ============================================================

export interface Audit {
  id: string;
  tenant_id: string;
  code: string;
  title: string;
  audit_type: AuditType;
  description?: string | null;
  status: AuditStatus;
  start_date?: Date | null;
  end_date?: Date | null;
  lead_auditor_id: string;
  business_unit_id?: string | null;
  metadata: Record<string, unknown>;
  created_at: Date;
  updated_at: Date;
  created_by: string;
  updated_by: string;
  version: number;
  // Expanded relations (optional)
  lead_auditor?: User;
}

export interface AuditRequest {
  id: string;
  tenant_id: string;
  audit_id: string;
  title: string;
  description?: string | null;
  due_date?: Date | null;
  status: string;
  assignee_id: string;
  control_id?: string | null;
  priority: Priority;
  notes?: string | null;
  created_at: Date;
  updated_at: Date;
  // Expanded relations (optional)
  audit?: Audit;
  assignee?: User;
  control?: Control;
}

export interface AuditWalkthrough {
  id: string;
  tenant_id: string;
  audit_id: string;
  title: string;
  conducted_by_id: string;
  conducted_at: Date;
  participants: unknown[];
  notes?: string | null;
  created_at: Date;
  updated_at: Date;
  // Expanded relations (optional)
  audit?: Audit;
  conducted_by?: User;
}

export interface Finding {
  id: string;
  tenant_id: string;
  audit_id?: string | null;
  control_id?: string | null;
  risk_id?: string | null;
  title: string;
  description?: string | null;
  severity: FindingSeverity;
  status: FindingStatus;
  root_cause?: string | null;
  owner_user_id: string;
  due_date?: Date | null;
  closed_at?: Date | null;
  retest_date?: Date | null;
  retest_result?: string | null;
  created_at: Date;
  updated_at: Date;
  created_by: string;
  updated_by: string;
  version: number;
  // Expanded relations (optional)
  owner?: User;
  capa_actions?: CAPAAction[];
}

export interface CAPAAction {
  id: string;
  tenant_id: string;
  finding_id: string;
  title: string;
  description?: string | null;
  assignee_id: string;
  due_date: Date;
  status: CAPAStatus;
  completed_at?: Date | null;
  evidence_id?: string | null;
  created_at: Date;
  updated_at: Date;
  // Expanded relations (optional)
  finding?: Finding;
  assignee?: User;
}

// ============================================================
// EVIDENCE
// ============================================================

export interface EvidenceItem {
  id: string;
  tenant_id: string;
  name: string;
  description?: string | null;
  source_type: SourceType;
  object_key: string;
  mime_type: string;
  file_size: bigint;
  hash_sha256: string;
  classification: Classification;
  review_status: ReviewStatus;
  uploaded_by_id: string;
  reviewed_by_id?: string | null;
  reviewed_at?: Date | null;
  review_notes?: string | null;
  valid_from?: Date | null;
  valid_until?: Date | null;
  metadata: Record<string, unknown>;
  created_at: Date;
  updated_at: Date;
  deleted_at?: Date | null;
  // Expanded relations (optional)
  uploaded_by?: User;
  reviewed_by?: User;
  versions?: EvidenceVersion[];
}

export interface EvidenceVersion {
  id: string;
  evidence_item_id: string;
  version_number: number;
  object_key: string;
  hash_sha256: string;
  file_size: bigint;
  uploaded_by_id: string;
  change_note?: string | null;
  created_at: Date;
  // Expanded relations (optional)
  uploaded_by?: User;
}

export interface EvidenceLink {
  id: string;
  tenant_id: string;
  evidence_item_id: string;
  entity_type: string;
  entity_id: string;
  purpose?: string | null;
  created_at: Date;
  created_by: string;
}

export interface EvidenceRequest {
  id: string;
  tenant_id: string;
  title: string;
  description?: string | null;
  requested_by_id: string;
  assignee_id: string;
  control_id?: string | null;
  audit_request_id?: string | null;
  due_date: Date;
  status: EvidenceRequestStatus;
  created_at: Date;
  updated_at: Date;
  // Expanded relations (optional)
  requested_by?: User;
  assignee?: User;
  control?: Control;
}

// ============================================================
// EXCEPTIONS
// ============================================================

export interface Exception {
  id: string;
  tenant_id: string;
  title: string;
  description?: string | null;
  exception_type: ExceptionType;
  control_id?: string | null;
  requirement_id?: string | null;
  justification: string;
  compensating_control?: string | null;
  risk_impact?: string | null;
  status: ExceptionStatus;
  requested_by_id: string;
  approved_by_id?: string | null;
  approved_at?: Date | null;
  valid_from: Date;
  valid_until: Date;
  created_at: Date;
  updated_at: Date;
  version: number;
  // Expanded relations (optional)
  requested_by?: User;
  approved_by?: User;
}

// ============================================================
// VENDORS
// ============================================================

export interface Vendor {
  id: string;
  tenant_id: string;
  name: string;
  description?: string | null;
  category: string;
  tier: VendorTier;
  status: VendorStatus;
  primary_contact_name?: string | null;
  primary_contact_email?: string | null;
  website?: string | null;
  contract_ref?: string | null;
  created_at: Date;
  updated_at: Date;
  created_by: string;
  updated_by: string;
  deleted_at?: Date | null;
}

export interface VendorAssessment {
  id: string;
  tenant_id: string;
  vendor_id: string;
  title: string;
  assessment_type: string;
  status: string;
  assessor_id: string;
  assessed_at?: Date | null;
  risk_level: RiskLevel;
  score?: number | null;
  notes?: string | null;
  due_date?: Date | null;
  created_at: Date;
  updated_at: Date;
  // Expanded relations (optional)
  vendor?: Vendor;
  assessor?: User;
}

// ============================================================
// PLATFORM
// ============================================================

export interface ActivityLog {
  id: string;
  tenant_id: string;
  actor_id: string;
  actor_email: string;
  action: string;
  entity_type: string;
  entity_id: string;
  entity_name?: string | null;
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
  metadata?: Record<string, unknown> | null;
  ip_address: string;
  user_agent: string;
  request_id: string;
  timestamp: Date;
}

export interface Comment {
  id: string;
  tenant_id: string;
  entity_type: string;
  entity_id: string;
  author_id: string;
  body: string;
  parent_id?: string | null;
  created_at: Date;
  updated_at: Date;
  deleted_at?: Date | null;
  // Expanded relations (optional)
  author?: User;
  replies?: Comment[];
}

export interface Notification {
  id: string;
  tenant_id: string;
  user_id: string;
  type: NotificationType;
  title: string;
  body: string;
  entity_type?: string | null;
  entity_id?: string | null;
  is_read: boolean;
  read_at?: Date | null;
  created_at: Date;
}

// ============================================================
// GENERIC RESPONSE WRAPPERS
// ============================================================

export interface PaginatedResponse<T> {
  data: T[];
  total: number;
  page: number;
  limit: number;
  total_pages: number;
  has_next: boolean;
  has_prev: boolean;
}

export interface ApiResponse<T = unknown> {
  success: boolean;
  data?: T;
  error?: {
    code: string;
    message: string;
    details?: Record<string, unknown>;
  };
  request_id: string;
  timestamp: string;
}

// ============================================================
// DASHBOARD / ANALYTICS
// ============================================================

export interface DashboardMetrics {
  controls: {
    total: number;
    active: number;
    overdue_tests: number;
    health_avg: number;
  };
  risks: {
    total: number;
    open: number;
    critical: number;
    high: number;
  };
  findings: {
    total: number;
    open: number;
    overdue: number;
    critical: number;
  };
  audits: {
    total: number;
    in_progress: number;
    completed: number;
  };
  exceptions: {
    total: number;
    active: number;
    expiring_soon: number;
  };
  evidence: {
    total: number;
    pending_review: number;
    expiring_soon: number;
  };
}

export interface ComplianceReadiness {
  framework_id: string;
  framework_name: string;
  total_requirements: number;
  compliant: number;
  partial: number;
  non_compliant: number;
  not_assessed: number;
  score: number;
  last_assessed_at?: Date | null;
}
