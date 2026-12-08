-- Vendor TPRM Extension Migration

-- ─────────────────────────────────────────────
-- NEW ENUMS
-- ─────────────────────────────────────────────

CREATE TYPE "vendor_lifecycle_status" AS ENUM (
  'PROSPECTIVE', 'REGISTRATION', 'DUE_DILIGENCE', 'RISK_ASSESSMENT',
  'SECURITY_REVIEW', 'COMPLIANCE_REVIEW', 'PENDING_APPROVAL', 'ACTIVE',
  'PERIODIC_REVIEW', 'OFFBOARDING', 'TERMINATED', 'ARCHIVED'
);

CREATE TYPE "vendor_risk_rating" AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL');

CREATE TYPE "vendor_category_type" AS ENUM (
  'CLOUD_PROVIDER', 'SAAS_PROVIDER', 'INFRASTRUCTURE_PROVIDER',
  'MANAGED_SERVICE_PROVIDER', 'OUTSOURCING_PARTNER', 'SOFTWARE_VENDOR',
  'HARDWARE_VENDOR', 'SECURITY_VENDOR', 'TELECOM_PROVIDER', 'PAYMENT_PROCESSOR',
  'DATA_PROCESSOR', 'HR_PARTNER', 'CONSULTING_FIRM', 'FINANCIAL_INSTITUTION', 'OTHER'
);

CREATE TYPE "vendor_certificate_type" AS ENUM (
  'ISO_27001', 'ISO_27701', 'ISO_22301', 'SOC2_TYPE1', 'SOC2_TYPE2',
  'PCI_DSS_AOC', 'CYBER_INSURANCE', 'BUSINESS_LICENSE', 'GDPR_DPA', 'OTHER'
);

CREATE TYPE "vendor_certificate_status" AS ENUM ('VALID', 'EXPIRING_SOON', 'EXPIRED', 'REVOKED');

CREATE TYPE "vendor_compliance_framework" AS ENUM (
  'ISO_27001', 'ISO_27701', 'ISO_22301', 'SOC2', 'PCI_DSS', 'GDPR',
  'HIPAA', 'RBI_GUIDELINES', 'CERT_IN', 'INTERNAL_POLICY', 'OTHER'
);

CREATE TYPE "vendor_coverage_status" AS ENUM ('FULL', 'PARTIAL', 'NONE', 'NOT_APPLICABLE');

-- ─────────────────────────────────────────────
-- EXTEND VENDORS TABLE
-- ─────────────────────────────────────────────

ALTER TABLE "vendors"
  ADD COLUMN IF NOT EXISTS "legal_name" TEXT,
  ADD COLUMN IF NOT EXISTS "category_type" "vendor_category_type",
  ADD COLUMN IF NOT EXISTS "lifecycle_status" "vendor_lifecycle_status" NOT NULL DEFAULT 'ACTIVE',
  ADD COLUMN IF NOT EXISTS "overall_risk_rating" "vendor_risk_rating" NOT NULL DEFAULT 'LOW',
  ADD COLUMN IF NOT EXISTS "risk_last_reviewed_at" TIMESTAMP(6),
  ADD COLUMN IF NOT EXISTS "country" TEXT,
  ADD COLUMN IF NOT EXISTS "state" TEXT,
  ADD COLUMN IF NOT EXISTS "city" TEXT,
  ADD COLUMN IF NOT EXISTS "industry" TEXT,
  ADD COLUMN IF NOT EXISTS "critical_business_function" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "business_unit" TEXT;

CREATE INDEX IF NOT EXISTS "vendors_tenant_id_lifecycle_status_idx" ON "vendors"("tenant_id", "lifecycle_status");
CREATE INDEX IF NOT EXISTS "vendors_tenant_id_overall_risk_rating_idx" ON "vendors"("tenant_id", "overall_risk_rating");

-- ─────────────────────────────────────────────
-- VENDOR CONTACTS
-- ─────────────────────────────────────────────

CREATE TABLE "vendor_contacts" (
  "id"          UUID NOT NULL DEFAULT gen_random_uuid(),
  "tenant_id"   UUID NOT NULL,
  "vendor_id"   UUID NOT NULL,
  "is_primary"  BOOLEAN NOT NULL DEFAULT false,
  "name"        TEXT NOT NULL,
  "title"       TEXT,
  "email"       TEXT NOT NULL,
  "phone"       TEXT,
  "created_at"  TIMESTAMP(6) NOT NULL DEFAULT now(),
  "updated_at"  TIMESTAMP(6) NOT NULL,
  "deleted_at"  TIMESTAMP(6),
  CONSTRAINT "vendor_contacts_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "vendor_contacts"
  ADD CONSTRAINT "vendor_contacts_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "vendor_contacts_vendor_id_fkey" FOREIGN KEY ("vendor_id") REFERENCES "vendors"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE INDEX "vendor_contacts_tenant_id_vendor_id_idx" ON "vendor_contacts"("tenant_id", "vendor_id");

-- ─────────────────────────────────────────────
-- VENDOR CERTIFICATES
-- ─────────────────────────────────────────────

CREATE TABLE "vendor_certificates" (
  "id"                 UUID NOT NULL DEFAULT gen_random_uuid(),
  "tenant_id"          UUID NOT NULL,
  "vendor_id"          UUID NOT NULL,
  "certificate_type"   "vendor_certificate_type" NOT NULL,
  "status"             "vendor_certificate_status" NOT NULL DEFAULT 'VALID',
  "issuer"             TEXT,
  "certificate_number" TEXT,
  "issued_date"        TIMESTAMP(6) NOT NULL,
  "expiry_date"        TIMESTAMP(6) NOT NULL,
  "file_url"           TEXT,
  "notes"              TEXT,
  "created_by"         UUID NOT NULL,
  "created_at"         TIMESTAMP(6) NOT NULL DEFAULT now(),
  "updated_at"         TIMESTAMP(6) NOT NULL,
  "deleted_at"         TIMESTAMP(6),
  CONSTRAINT "vendor_certificates_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "vendor_certificates"
  ADD CONSTRAINT "vendor_certificates_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "vendor_certificates_vendor_id_fkey" FOREIGN KEY ("vendor_id") REFERENCES "vendors"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE INDEX "vendor_certificates_tenant_id_vendor_id_idx" ON "vendor_certificates"("tenant_id", "vendor_id");
CREATE INDEX "vendor_certificates_tenant_id_status_idx" ON "vendor_certificates"("tenant_id", "status");
CREATE INDEX "vendor_certificates_expiry_date_idx" ON "vendor_certificates"("expiry_date");

-- ─────────────────────────────────────────────
-- VENDOR RISK ASSESSMENTS
-- ─────────────────────────────────────────────

CREATE TABLE "vendor_risk_assessments" (
  "id"                  UUID NOT NULL DEFAULT gen_random_uuid(),
  "tenant_id"           UUID NOT NULL,
  "vendor_id"           UUID NOT NULL,
  "assessed_by_id"      UUID,
  "version"             INTEGER NOT NULL DEFAULT 1,
  "inherent_likelihood" INTEGER NOT NULL,
  "inherent_impact"     INTEGER NOT NULL,
  "inherent_score"      INTEGER NOT NULL,
  "inherent_rating"     "vendor_risk_rating" NOT NULL,
  "residual_likelihood" INTEGER NOT NULL,
  "residual_impact"     INTEGER NOT NULL,
  "residual_score"      INTEGER NOT NULL,
  "residual_rating"     "vendor_risk_rating" NOT NULL,
  "controls_applied"    TEXT[] NOT NULL DEFAULT '{}',
  "notes"               TEXT,
  "reviewed_at"         TIMESTAMP(6) NOT NULL DEFAULT now(),
  "next_review_date"    TIMESTAMP(6),
  "created_at"          TIMESTAMP(6) NOT NULL DEFAULT now(),
  "updated_at"          TIMESTAMP(6) NOT NULL,
  CONSTRAINT "vendor_risk_assessments_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "vendor_risk_assessments"
  ADD CONSTRAINT "vendor_risk_assessments_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "vendor_risk_assessments_vendor_id_fkey" FOREIGN KEY ("vendor_id") REFERENCES "vendors"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "vendor_risk_assessments_assessed_by_id_fkey" FOREIGN KEY ("assessed_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "vendor_risk_assessments_tenant_id_vendor_id_idx" ON "vendor_risk_assessments"("tenant_id", "vendor_id");

-- ─────────────────────────────────────────────
-- VENDOR COMPLIANCE MAPPINGS
-- ─────────────────────────────────────────────

CREATE TABLE "vendor_compliance_mappings" (
  "id"               UUID NOT NULL DEFAULT gen_random_uuid(),
  "tenant_id"        UUID NOT NULL,
  "vendor_id"        UUID NOT NULL,
  "framework"        "vendor_compliance_framework" NOT NULL,
  "coverage_status"  "vendor_coverage_status" NOT NULL DEFAULT 'NONE',
  "notes"            TEXT,
  "evidence_url"     TEXT,
  "reviewed_at"      TIMESTAMP(6),
  "next_review_date" TIMESTAMP(6),
  "created_by"       UUID NOT NULL,
  "created_at"       TIMESTAMP(6) NOT NULL DEFAULT now(),
  "updated_at"       TIMESTAMP(6) NOT NULL,
  CONSTRAINT "vendor_compliance_mappings_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "vendor_compliance_mappings_tenant_vendor_framework_key" UNIQUE ("tenant_id", "vendor_id", "framework")
);

ALTER TABLE "vendor_compliance_mappings"
  ADD CONSTRAINT "vendor_compliance_mappings_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "vendor_compliance_mappings_vendor_id_fkey" FOREIGN KEY ("vendor_id") REFERENCES "vendors"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE INDEX "vendor_compliance_mappings_tenant_id_vendor_id_idx" ON "vendor_compliance_mappings"("tenant_id", "vendor_id");

-- ─────────────────────────────────────────────
-- VENDOR LIFECYCLE EVENTS
-- ─────────────────────────────────────────────

CREATE TABLE "vendor_lifecycle_events" (
  "id"              UUID NOT NULL DEFAULT gen_random_uuid(),
  "tenant_id"       UUID NOT NULL,
  "vendor_id"       UUID NOT NULL,
  "from_status"     TEXT,
  "to_status"       TEXT NOT NULL,
  "triggered_by_id" UUID,
  "notes"           TEXT,
  "occurred_at"     TIMESTAMP(6) NOT NULL DEFAULT now(),
  CONSTRAINT "vendor_lifecycle_events_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "vendor_lifecycle_events"
  ADD CONSTRAINT "vendor_lifecycle_events_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "vendor_lifecycle_events_vendor_id_fkey" FOREIGN KEY ("vendor_id") REFERENCES "vendors"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE INDEX "vendor_lifecycle_events_tenant_id_vendor_id_idx" ON "vendor_lifecycle_events"("tenant_id", "vendor_id");
