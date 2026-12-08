// ============================================================
// Secureline GRC Platform — API Types
// ============================================================

// ── Pagination ──────────────────────────────────────────────

export interface PaginatedResponse<T> {
  data: T[];
  meta: {
    total: number;
    page: number;
    pageSize: number;
    totalPages: number;
    hasNextPage: boolean;
    hasPrevPage: boolean;
  };
}

export interface ApiResponse<T> {
  data: T;
  message?: string;
  success: boolean;
}

export interface ApiError {
  message: string;
  code: string;
  statusCode: number;
  details?: Record<string, string[]>;
}

// ── Common ───────────────────────────────────────────────────

export type SeverityLevel = 'critical' | 'high' | 'medium' | 'low' | 'info';
export type EntityStatus = 'active' | 'draft' | 'review' | 'archived' | 'deprecated';
export type RiskStatus = 'open' | 'accepted' | 'mitigated' | 'transferred' | 'closed';
export type AuditStatus = 'planning' | 'fieldwork' | 'review' | 'final' | 'closed' | 'cancelled';
export type EvidenceStatus = 'pending_review' | 'approved' | 'rejected' | 'expired' | 'expiring_soon';
export type FindingStatus = 'open' | 'in_progress' | 'remediated' | 'accepted' | 'closed' | 'reopened';
export type ExceptionStatus = 'pending' | 'approved' | 'rejected' | 'expired' | 'active';
export type VendorStatus = 'active' | 'inactive' | 'under_review' | 'terminated';
export type UserRole = 'super_admin' | 'tenant_admin' | 'compliance_manager' | 'auditor' | 'control_owner' | 'viewer';
export type AutomationLevel = 'manual' | 'semi_automated' | 'fully_automated';
export type ControlCategory = 'technical' | 'administrative' | 'physical' | 'operational';
export type ControlHealth = 'effective' | 'partially_effective' | 'ineffective' | 'not_tested';
export type RiskCategory = 'strategic' | 'operational' | 'financial' | 'compliance' | 'reputational' | 'technology' | 'third_party';

// ── Tenant ───────────────────────────────────────────────────

export interface Tenant {
  id: string;
  name: string;
  slug: string;
  logo?: string;
  primaryColor?: string;
  plan: 'starter' | 'professional' | 'enterprise';
  isActive: boolean;
  settings: TenantSettings;
  createdAt: string;
  updatedAt: string;
}

export interface TenantSettings {
  mfaRequired: boolean;
  ssoEnabled: boolean;
  ssoProvider?: string;
  allowedDomains: string[];
  sessionTimeoutMinutes: number;
  dataRetentionDays: number;
  timezone: string;
  dateFormat: string;
  notifications: {
    email: boolean;
    slack: boolean;
    webhook: boolean;
  };
}

// ── User ─────────────────────────────────────────────────────

export interface User {
  id: string;
  tenantId: string;
  email: string;
  firstName: string;
  lastName: string;
  fullName: string;
  avatar?: string;
  role: UserRole;
  isActive: boolean;
  lastLoginAt?: string;
  mfaEnabled: boolean;
  departments: string[];
  permissions: string[];
  createdAt: string;
  updatedAt: string;
}

export interface UserWithTenant extends User {
  tenant: Tenant;
}

// ── Framework ────────────────────────────────────────────────

export interface Framework {
  id: string;
  tenantId: string;
  name: string;
  shortName: string;
  version: string;
  description?: string;
  issuer?: string;
  isActive: boolean;
  requirementCount: number;
  readinessScore?: number;
  createdAt: string;
  updatedAt: string;
}

export interface Requirement {
  id: string;
  frameworkId: string;
  framework: Pick<Framework, 'id' | 'name' | 'shortName'>;
  code: string;
  title: string;
  description: string;
  category?: string;
  section?: string;
  isActive: boolean;
  controlCount: number;
  complianceStatus: 'compliant' | 'partial' | 'non_compliant' | 'not_applicable';
  createdAt: string;
  updatedAt: string;
}

// ── Control ──────────────────────────────────────────────────

export interface Control {
  id: string;
  tenantId: string;
  code: string;
  title: string;
  description: string;
  category: ControlCategory;
  status: EntityStatus;
  automationLevel: AutomationLevel;
  healthScore: number;
  health: ControlHealth;
  owner?: User;
  ownerId?: string;
  frameworkCount: number;
  requirementIds: string[];
  requirements?: Requirement[];
  lastTestedAt?: string;
  nextReviewDate?: string;
  testFrequency?: 'daily' | 'weekly' | 'monthly' | 'quarterly' | 'annually';
  evidenceCount: number;
  openFindingCount: number;
  tags: string[];
  metadata: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface ControlTest {
  id: string;
  controlId: string;
  testedBy: User;
  testedAt: string;
  result: 'pass' | 'fail' | 'partial' | 'not_applicable';
  notes?: string;
  evidenceIds: string[];
  nextTestDate?: string;
}

// ── Asset Management ─────────────────────────────────────────

export type AssetType =
  | 'COMPUTE_INSTANCE'
  | 'CONTAINER_PLATFORM'
  | 'STORAGE_DATABASE'
  | 'VIRTUAL_NETWORK'
  | 'SERVERLESS_FUNCTION'
  | 'MONITORING_LOGGING'
  | 'KEY_MANAGEMENT'
  | 'MOBILE_DEVICE'
  | 'IDENTITY_USER'
  | 'IDENTITY_ROLE'
  | 'IDENTITY_GROUP'
  | 'CODE_REPO';

export type AssetStatus =
  | 'DRAFT'
  | 'ACTIVE'
  | 'IN_SERVICE'
  | 'MAINTENANCE'
  | 'SUSPENDED'
  | 'DECOMMISSION_PLANNED'
  | 'RETIRED'
  | 'ARCHIVED';

export type AssetClassification =
  | 'PUBLIC'
  | 'INTERNAL'
  | 'CONFIDENTIAL'
  | 'RESTRICTED'
  | 'HIGHLY_RESTRICTED';

export type CIARating = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
export type AccountIdentityType = 'ASSIGN_EMPLOYEE' | 'NON_PERSONNEL' | 'EXTERNAL_CONTRACTOR';
export type AssetEnvironment = 'DEVELOPMENT' | 'TEST' | 'UAT' | 'PRODUCTION';
export type AssetRelationshipType =
  | 'PARENT_OF' | 'CHILD_OF' | 'DEPENDS_ON' | 'CONNECTED_TO'
  | 'HOSTED_ON' | 'PROTECTS' | 'USES' | 'MANAGED_BY';

type AssetUserRef = { id: string; firstName: string; lastName: string; email: string; avatarUrl?: string };

export interface Asset {
  id: string;
  tenantId: string;
  resourceId: string;
  resourceName: string;
  assetType: AssetType;
  assetStatus: AssetStatus;
  source?: string;
  region?: string;
  description?: string;
  link?: string;
  resourceType?: string;
  serialNumber?: string;

  // Ownership
  ownerId?: string;
  owner?: AssetUserRef | null;
  technicalOwnerId?: string;
  technicalOwner?: AssetUserRef | null;
  custodianId?: string;
  custodian?: AssetUserRef | null;
  assignedEmployeeId?: string;
  assignedEmployee?: AssetUserRef | null;
  accountIdentityType?: AccountIdentityType;
  department?: string;
  businessUnitId?: string;
  costCenter?: string;
  projectName?: string;
  businessProcess?: string;
  criticalService?: string;

  // Vendor
  vendorName?: string;
  supplierName?: string;
  mspName?: string;

  // Classification & CIA
  classification?: AssetClassification;
  environment?: AssetEnvironment;
  isCriticalData: boolean;
  isMonitoringEnabled: boolean;
  isIgnored: boolean;
  confidentialityLevel?: CIARating;
  integrityLevel?: CIARating;
  availabilityLevel?: CIARating;
  criticalityScore?: number | null;

  // Technical
  hostname?: string;
  ipAddress?: string;
  macAddress?: string;
  operatingSystem?: string;
  osVersion?: string;
  databaseName?: string;
  cloudProvider?: string;
  location?: string;

  // Risk linkage (primary FK — backward compat)
  riskId?: string;
  linkedRisk?: { id: string; code: string; title: string; status: string; priority: string } | null;

  // Financial / Lifecycle
  purchaseCost?: number;
  annualCost?: number;
  licenseCost?: number;
  renewalDate?: string;
  acquisitionDate?: string;
  goLiveDate?: string;
  lastReviewDate?: string;
  nextReviewDate?: string;
  retirementDate?: string;

  tags: string[];
  extraData?: Record<string, unknown>;
  version: number;
  createdBy?: string;
  updatedBy?: string;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string;
}

export interface AssetLinkedControl {
  id: string;
  linkedAt: string;
  control: {
    id: string;
    code: string;
    title: string;
    status: string;
    category: string;
    healthScore?: number | null;
  };
}

export interface AssetLinkedRisk {
  id: string;
  linkedAt: string;
  risk: {
    id: string;
    code: string;
    title: string;
    status: string;
    priority: string;
    residualScore?: number | null;
    treatmentStatus?: string | null;
  };
}

export interface AssetLinkedPolicy {
  id: string;
  policyId: string;
  linkedAt: string;
}

export interface AssetRelationship {
  id: string;
  direction: 'inbound' | 'outbound';
  relationshipType: AssetRelationshipType;
  description?: string | null;
  relatedAsset: {
    id: string;
    resourceId: string;
    resourceName: string;
    assetType: AssetType;
    assetStatus: AssetStatus;
  };
  createdAt: string;
}

export interface AssetAuditLogEntry {
  id: string;
  action: string;
  fieldName?: string | null;
  oldValue?: string | null;
  newValue?: string | null;
  actorId: string;
  actorEmail: string;
  ipAddress?: string | null;
  createdAt: string;
}

export interface AssetMetrics {
  total: number;
  active: number;
  retired: number;
  archived: number;
  criticalData: number;
  withoutOwners: number;
  withoutRisks: number;
  withoutControls: number;
  withoutPolicies: number;
  pendingReview: number;
  ignored: number;
  byType: Record<string, number>;
  byStatus: Record<string, number>;
  bySource: Record<string, number>;
  byEnvironment: Record<string, number>;
  byClassification: Record<string, number>;
}

export interface AssetQueryParams {
  page?: number;
  limit?: number;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
  assetType?: AssetType;
  assetStatus?: AssetStatus;
  source?: string;
  ownerId?: string;
  isIgnored?: boolean;
  isCriticalData?: boolean;
  environment?: string;
  classification?: string;
  includeArchived?: boolean;
  search?: string;
}

/** URL slug → AssetType mapping (matches backend ASSET_TYPE_SLUG_MAP). */
export const ASSET_TYPE_SLUGS: Record<string, AssetType> = {
  virtual_machines:     'COMPUTE_INSTANCE',
  containers:           'CONTAINER_PLATFORM',
  object_storage:       'STORAGE_DATABASE',
  virtual_networks:     'VIRTUAL_NETWORK',
  serverless_functions: 'SERVERLESS_FUNCTION',
  monitoring_logging:   'MONITORING_LOGGING',
  key_management:       'KEY_MANAGEMENT',
  mobile_devices:       'MOBILE_DEVICE',
  users:                'IDENTITY_USER',
  roles:                'IDENTITY_ROLE',
  groups:               'IDENTITY_GROUP',
  version_control:      'CODE_REPO',
};

export const ASSET_TYPE_LABELS: Record<AssetType, string> = {
  COMPUTE_INSTANCE:    'Compute Instances',
  CONTAINER_PLATFORM:  'Container Platforms',
  STORAGE_DATABASE:    'Storage & Databases',
  VIRTUAL_NETWORK:     'Virtual Network (VPCs)',
  SERVERLESS_FUNCTION: 'Serverless Functions',
  MONITORING_LOGGING:  'Monitoring & Logging',
  KEY_MANAGEMENT:      'Key Management',
  MOBILE_DEVICE:       'Mobile Devices',
  IDENTITY_USER:       'Identity Users',
  IDENTITY_ROLE:       'Identity Roles',
  IDENTITY_GROUP:      'Identity Groups',
  CODE_REPO:           'Code Repo',
};

// ── Risk ─────────────────────────────────────────────────────

export interface Risk {
  id: string;
  tenantId: string;
  code: string;
  title: string;
  description: string;
  category: RiskCategory;
  status: RiskStatus;
  owner?: User;
  ownerId?: string;
  inherentLikelihood: number;  // 1–5
  inherentImpact: number;      // 1–5
  inherentScore: number;       // computed
  residualLikelihood: number;  // 1–5
  residualImpact: number;      // 1–5
  residualScore: number;       // computed
  targetLikelihood?: number;
  targetImpact?: number;
  controlIds: string[];
  controls?: Pick<Control, 'id' | 'code' | 'title'>[];
  treatmentStrategy?: 'mitigate' | 'accept' | 'transfer' | 'avoid';
  treatmentPlan?: string;
  reviewDate?: string;
  acceptedBy?: User;
  acceptedAt?: string;
  tags: string[];
  createdAt: string;
  updatedAt: string;
}

// ── Evidence ─────────────────────────────────────────────────

export interface Evidence {
  id: string;
  tenantId: string;
  name: string;
  description?: string;
  type: 'document' | 'screenshot' | 'log' | 'report' | 'config' | 'other';
  status: EvidenceStatus;
  fileName: string;
  fileSize: number;
  mimeType: string;
  storageKey: string;
  uploadedBy: User;
  uploadedAt: string;
  validFrom?: string;
  validUntil?: string;
  reviewedBy?: User;
  reviewedAt?: string;
  reviewNotes?: string;
  linkedControls: Pick<Control, 'id' | 'code' | 'title'>[];
  linkedAudits: Pick<Audit, 'id' | 'code' | 'title'>[];
  version: number;
  previousVersionId?: string;
  tags: string[];
  createdAt: string;
  updatedAt: string;
}

export interface EvidenceVersion {
  id: string;
  evidenceId: string;
  version: number;
  fileName: string;
  fileSize: number;
  uploadedBy: User;
  uploadedAt: string;
  changeNote?: string;
}

// ── Finding ──────────────────────────────────────────────────

export interface Finding {
  id: string;
  tenantId: string;
  code: string;
  title: string;
  description: string;
  severity: SeverityLevel;
  status: FindingStatus;
  source: 'audit' | 'control_test' | 'vulnerability_scan' | 'manual' | 'external';
  owner?: User;
  ownerId?: string;
  auditId?: string;
  audit?: Pick<Audit, 'id' | 'code' | 'title'>;
  controlId?: string;
  control?: Pick<Control, 'id' | 'code' | 'title'>;
  dueDate?: string;
  remediationPlan?: string;
  remediationNotes?: string;
  closedAt?: string;
  closedBy?: User;
  evidenceIds: string[];
  tags: string[];
  createdAt: string;
  updatedAt: string;
}

// ── Audit ─────────────────────────────────────────────────────

export interface Audit {
  id: string;
  tenantId: string;
  code: string;
  title: string;
  description?: string;
  type: 'internal' | 'external' | 'regulatory' | 'self_assessment';
  status: AuditStatus;
  leadAuditor?: User;
  leadAuditorId?: string;
  auditors: User[];
  frameworkIds: string[];
  frameworks?: Pick<Framework, 'id' | 'name' | 'shortName'>[];
  startDate?: string;
  endDate?: string;
  reportDate?: string;
  scope: string;
  objectives: string[];
  evidenceRequestCount: number;
  findingCount: number;
  openFindingCount: number;
  progress: number;  // 0–100
  tags: string[];
  createdAt: string;
  updatedAt: string;
}

export interface EvidenceRequest {
  id: string;
  auditId: string;
  title: string;
  description: string;
  status: 'open' | 'submitted' | 'approved' | 'rejected' | 'not_applicable';
  assignee?: User;
  assigneeId?: string;
  dueDate?: string;
  submittedAt?: string;
  evidenceIds: string[];
  notes?: string;
  requirementIds: string[];
}

export interface AuditWalkthrough {
  id: string;
  auditId: string;
  title: string;
  description?: string;
  controlIds: string[];
  conductedWith?: string;
  conductedAt?: string;
  notes?: string;
  status: 'planned' | 'scheduled' | 'completed' | 'cancelled';
}

// ── Exception ────────────────────────────────────────────────

export interface Exception {
  id: string;
  tenantId: string;
  code: string;
  title: string;
  description: string;
  status: ExceptionStatus;
  type: 'policy' | 'control' | 'risk_acceptance' | 'regulatory';
  owner?: User;
  ownerId?: string;
  requestedBy?: User;
  requestedAt?: string;
  approvedBy?: User;
  approvedAt?: string;
  rejectedBy?: User;
  rejectedAt?: string;
  rejectionReason?: string;
  compensatingControls?: string;
  riskAccepted?: boolean;
  startDate?: string;
  expiryDate?: string;
  reviewDate?: string;
  controlId?: string;
  control?: Pick<Control, 'id' | 'code' | 'title'>;
  riskId?: string;
  risk?: Pick<Risk, 'id' | 'code' | 'title'>;
  tags: string[];
  createdAt: string;
  updatedAt: string;
}

// ── Vendor ───────────────────────────────────────────────────

export interface Vendor {
  id: string;
  tenantId: string;
  name: string;
  description?: string;
  website?: string;
  status: VendorStatus;
  riskTier: 'critical' | 'high' | 'medium' | 'low';
  category: string;
  owner?: User;
  ownerId?: string;
  contactName?: string;
  contactEmail?: string;
  contractStart?: string;
  contractEnd?: string;
  lastReviewedAt?: string;
  nextReviewDate?: string;
  overallRiskScore?: number;
  certifications: string[];
  tags: string[];
  createdAt: string;
  updatedAt: string;
}

// ── Dashboard ────────────────────────────────────────────────

export interface DashboardMetrics {
  complianceScore: number;
  complianceScoreChange: number;
  openFindings: number;
  openFindingsChange: number;
  activeRisks: number;
  activeRisksChange: number;
  evidencePending: number;
  evidencePendingChange: number;
  findingsBySeverity: {
    critical: number;
    high: number;
    medium: number;
    low: number;
  };
  frameworkReadiness: {
    frameworkId: string;
    name: string;
    shortName: string;
    score: number;
  }[];
  riskHeatmap: {
    likelihood: number;
    impact: number;
    count: number;
  }[];
  overdueItems: OverdueItem[];
  recentActivity: ActivityItem[];
}

export interface OverdueItem {
  id: string;
  type: 'finding' | 'evidence_request' | 'exception' | 'control_review' | 'risk_review';
  title: string;
  code?: string;
  dueDate: string;
  owner?: string;
  severity?: SeverityLevel;
  daysOverdue: number;
}

export interface ActivityItem {
  id: string;
  type: string;
  action: string;
  entity: string;
  entityId: string;
  entityCode?: string;
  user: Pick<User, 'id' | 'fullName' | 'avatar'>;
  timestamp: string;
  metadata?: Record<string, unknown>;
}

// ── Auth ─────────────────────────────────────────────────────

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

export interface LoginRequest {
  email: string;
  password: string;
  tenantSlug?: string;
}

export interface LoginResponse {
  user: UserWithTenant;
  tokens: AuthTokens;
}

export interface RefreshTokenRequest {
  refreshToken: string;
}

// ── Query Params ─────────────────────────────────────────────

export interface PaginationParams {
  page?: number;
  pageSize?: number;
}

export interface SortParams {
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
}

export interface SearchParams {
  search?: string;
}

export type BaseQueryParams = PaginationParams & SortParams & SearchParams;

export interface ControlQueryParams extends BaseQueryParams {
  status?: EntityStatus | EntityStatus[];
  category?: ControlCategory | ControlCategory[];
  ownerId?: string;
  automationLevel?: AutomationLevel;
  frameworkId?: string;
  health?: ControlHealth;
}

export interface RiskQueryParams extends BaseQueryParams {
  status?: RiskStatus;
  category?: RiskCategory;
  ownerId?: string;
  minScore?: number;
  maxScore?: number;
}

export interface AuditQueryParams extends BaseQueryParams {
  status?: AuditStatus;
  type?: Audit['type'];
  leadAuditorId?: string;
  frameworkId?: string;
}

export interface EvidenceQueryParams extends BaseQueryParams {
  status?: EvidenceStatus;
  type?: Evidence['type'];
  uploadedById?: string;
  controlId?: string;
  auditId?: string;
  validFrom?: string;
  validUntil?: string;
}

export interface FindingQueryParams extends BaseQueryParams {
  status?: FindingStatus;
  severity?: SeverityLevel;
  ownerId?: string;
  auditId?: string;
  controlId?: string;
}
