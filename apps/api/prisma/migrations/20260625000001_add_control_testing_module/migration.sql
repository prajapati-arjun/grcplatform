-- Migration: 20260625000001_add_control_testing_module
-- Adds the Control Testing module tables:
--   control_test_plans, control_test_executions,
--   control_test_evidence, control_test_findings, control_test_review_logs

-- ── control_test_plans ────────────────────────────────────────────────────────
CREATE TABLE "control_test_plans" (
    "id"                   UUID        NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id"            UUID        NOT NULL,
    "plan_code"            TEXT        NOT NULL,
    "name"                 TEXT        NOT NULL,
    "description"          TEXT,
    "control_id"           UUID        NOT NULL,
    "plan_type"            TEXT        NOT NULL,
    "frequency"            TEXT        NOT NULL,
    "tester_id"            UUID,
    "reviewer_id"          UUID,
    "approver_id"          UUID,
    "planned_start"        TIMESTAMP(6),
    "planned_end"          TIMESTAMP(6),
    "next_scheduled"       TIMESTAMP(6),
    "sla_days"             INTEGER,
    "objective"            TEXT,
    "scope"                TEXT,
    "preconditions"        TEXT,
    "steps"                JSONB       NOT NULL DEFAULT '[]',
    "expected_result"      TEXT,
    "pass_criteria"        TEXT,
    "fail_criteria"        TEXT,
    "acceptance_threshold" DECIMAL(5,2),
    "sampling_method"      TEXT,
    "population_size"      INTEGER,
    "sample_size"          INTEGER,
    "sample_selection"     JSONB,
    "sampling_notes"       TEXT,
    "status"               TEXT        NOT NULL DEFAULT 'DRAFT',
    "metadata"             JSONB       NOT NULL DEFAULT '{}',
    "created_at"           TIMESTAMP(6) NOT NULL DEFAULT now(),
    "updated_at"           TIMESTAMP(6) NOT NULL DEFAULT now(),
    "created_by"           UUID        NOT NULL,
    "updated_by"           UUID        NOT NULL,
    "deleted_at"           TIMESTAMP(6),
    "version"              INTEGER     NOT NULL DEFAULT 1,

    CONSTRAINT "control_test_plans_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "control_test_plans"
    ADD CONSTRAINT "control_test_plans_tenant_id_plan_code_key"
        UNIQUE ("tenant_id", "plan_code");

CREATE INDEX "control_test_plans_tenant_id_idx"
    ON "control_test_plans"("tenant_id");

CREATE INDEX "control_test_plans_tenant_id_control_id_idx"
    ON "control_test_plans"("tenant_id", "control_id");

CREATE INDEX "control_test_plans_tenant_id_status_idx"
    ON "control_test_plans"("tenant_id", "status");

ALTER TABLE "control_test_plans"
    ADD CONSTRAINT "control_test_plans_tenant_id_fkey"
        FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "control_test_plans"
    ADD CONSTRAINT "control_test_plans_control_id_fkey"
        FOREIGN KEY ("control_id") REFERENCES "controls"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "control_test_plans"
    ADD CONSTRAINT "control_test_plans_tester_id_fkey"
        FOREIGN KEY ("tester_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "control_test_plans"
    ADD CONSTRAINT "control_test_plans_reviewer_id_fkey"
        FOREIGN KEY ("reviewer_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "control_test_plans"
    ADD CONSTRAINT "control_test_plans_approver_id_fkey"
        FOREIGN KEY ("approver_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ── control_test_executions ───────────────────────────────────────────────────
CREATE TABLE "control_test_executions" (
    "id"                        UUID        NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id"                 UUID        NOT NULL,
    "execution_code"            TEXT        NOT NULL,
    "plan_id"                   UUID,
    "control_id"                UUID        NOT NULL,
    "plan_type"                 TEXT        NOT NULL,
    "tester_id"                 UUID,
    "reviewer_id"               UUID,
    "approver_id"               UUID,
    "status"                    TEXT        NOT NULL DEFAULT 'PLANNED',
    "result"                    TEXT,
    "observation"               TEXT,
    "root_cause"                TEXT,
    "recommendations"           TEXT,
    "comments"                  TEXT,
    "design_effectiveness"      TEXT,
    "operational_effectiveness" TEXT,
    "overall_score"             TEXT,
    "effectiveness_pct"         DECIMAL(5,2),
    "planned_start"             TIMESTAMP(6),
    "planned_end"               TIMESTAMP(6),
    "actual_start"              TIMESTAMP(6),
    "actual_end"                TIMESTAMP(6),
    "submitted_at"              TIMESTAMP(6),
    "reviewed_at"               TIMESTAMP(6),
    "approved_at"               TIMESTAMP(6),
    "sampling_method"           TEXT,
    "population_size"           INTEGER,
    "sample_size"               INTEGER,
    "sample_selection"          JSONB,
    "sampling_notes"            TEXT,
    "is_retest"                 BOOLEAN     NOT NULL DEFAULT false,
    "original_execution_id"     UUID,
    "retest_reason"             TEXT,
    "metadata"                  JSONB       NOT NULL DEFAULT '{}',
    "created_at"                TIMESTAMP(6) NOT NULL DEFAULT now(),
    "updated_at"                TIMESTAMP(6) NOT NULL DEFAULT now(),
    "created_by"                UUID        NOT NULL,
    "updated_by"                UUID        NOT NULL,
    "deleted_at"                TIMESTAMP(6),
    "version"                   INTEGER     NOT NULL DEFAULT 1,

    CONSTRAINT "control_test_executions_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "control_test_executions"
    ADD CONSTRAINT "control_test_executions_tenant_id_execution_code_key"
        UNIQUE ("tenant_id", "execution_code");

CREATE INDEX "control_test_executions_tenant_id_idx"
    ON "control_test_executions"("tenant_id");

CREATE INDEX "control_test_executions_tenant_id_control_id_idx"
    ON "control_test_executions"("tenant_id", "control_id");

CREATE INDEX "control_test_executions_tenant_id_status_idx"
    ON "control_test_executions"("tenant_id", "status");

CREATE INDEX "control_test_executions_tenant_id_result_idx"
    ON "control_test_executions"("tenant_id", "result");

CREATE INDEX "control_test_executions_tenant_id_plan_id_idx"
    ON "control_test_executions"("tenant_id", "plan_id");

ALTER TABLE "control_test_executions"
    ADD CONSTRAINT "control_test_executions_tenant_id_fkey"
        FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "control_test_executions"
    ADD CONSTRAINT "control_test_executions_plan_id_fkey"
        FOREIGN KEY ("plan_id") REFERENCES "control_test_plans"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "control_test_executions"
    ADD CONSTRAINT "control_test_executions_control_id_fkey"
        FOREIGN KEY ("control_id") REFERENCES "controls"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "control_test_executions"
    ADD CONSTRAINT "control_test_executions_tester_id_fkey"
        FOREIGN KEY ("tester_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "control_test_executions"
    ADD CONSTRAINT "control_test_executions_reviewer_id_fkey"
        FOREIGN KEY ("reviewer_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "control_test_executions"
    ADD CONSTRAINT "control_test_executions_approver_id_fkey"
        FOREIGN KEY ("approver_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "control_test_executions"
    ADD CONSTRAINT "control_test_executions_original_execution_id_fkey"
        FOREIGN KEY ("original_execution_id") REFERENCES "control_test_executions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ── control_test_evidence ─────────────────────────────────────────────────────
CREATE TABLE "control_test_evidence" (
    "id"              UUID        NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id"       UUID        NOT NULL,
    "execution_id"    UUID        NOT NULL,
    "file_name"       TEXT        NOT NULL,
    "file_type"       TEXT        NOT NULL,
    "file_size_bytes" BIGINT      NOT NULL,
    "storage_key"     TEXT        NOT NULL,
    "evidence_type"   TEXT        NOT NULL,
    "description"     TEXT,
    "notes"           TEXT,
    "uploaded_by_id"  UUID        NOT NULL,
    "created_at"      TIMESTAMP(6) NOT NULL DEFAULT now(),
    "created_by"      UUID        NOT NULL,

    CONSTRAINT "control_test_evidence_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "control_test_evidence_tenant_id_execution_id_idx"
    ON "control_test_evidence"("tenant_id", "execution_id");

ALTER TABLE "control_test_evidence"
    ADD CONSTRAINT "control_test_evidence_tenant_id_fkey"
        FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "control_test_evidence"
    ADD CONSTRAINT "control_test_evidence_execution_id_fkey"
        FOREIGN KEY ("execution_id") REFERENCES "control_test_executions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "control_test_evidence"
    ADD CONSTRAINT "control_test_evidence_uploaded_by_id_fkey"
        FOREIGN KEY ("uploaded_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ── control_test_findings ─────────────────────────────────────────────────────
CREATE TABLE "control_test_findings" (
    "id"             UUID        NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id"      UUID        NOT NULL,
    "execution_id"   UUID        NOT NULL,
    "control_id"     UUID        NOT NULL,
    "title"          TEXT        NOT NULL,
    "description"    TEXT,
    "severity"       "finding_severity" NOT NULL,
    "status"         "finding_status"   NOT NULL DEFAULT 'OPEN',
    "root_cause"     TEXT,
    "recommendation" TEXT,
    "owner_id"       UUID,
    "due_date"       TIMESTAMP(6),
    "resolved_at"    TIMESTAMP(6),
    "metadata"       JSONB       NOT NULL DEFAULT '{}',
    "created_at"     TIMESTAMP(6) NOT NULL DEFAULT now(),
    "updated_at"     TIMESTAMP(6) NOT NULL DEFAULT now(),
    "created_by"     UUID        NOT NULL,
    "updated_by"     UUID        NOT NULL,

    CONSTRAINT "control_test_findings_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "control_test_findings_tenant_id_execution_id_idx"
    ON "control_test_findings"("tenant_id", "execution_id");

CREATE INDEX "control_test_findings_tenant_id_control_id_idx"
    ON "control_test_findings"("tenant_id", "control_id");

CREATE INDEX "control_test_findings_tenant_id_severity_status_idx"
    ON "control_test_findings"("tenant_id", "severity", "status");

ALTER TABLE "control_test_findings"
    ADD CONSTRAINT "control_test_findings_tenant_id_fkey"
        FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "control_test_findings"
    ADD CONSTRAINT "control_test_findings_execution_id_fkey"
        FOREIGN KEY ("execution_id") REFERENCES "control_test_executions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "control_test_findings"
    ADD CONSTRAINT "control_test_findings_control_id_fkey"
        FOREIGN KEY ("control_id") REFERENCES "controls"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "control_test_findings"
    ADD CONSTRAINT "control_test_findings_owner_id_fkey"
        FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ── control_test_review_logs ──────────────────────────────────────────────────
CREATE TABLE "control_test_review_logs" (
    "id"              UUID        NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id"       UUID        NOT NULL,
    "execution_id"    UUID        NOT NULL,
    "action"          TEXT        NOT NULL,
    "actor_id"        UUID        NOT NULL,
    "comments"        TEXT,
    "previous_status" TEXT,
    "new_status"      TEXT,
    "metadata"        JSONB       NOT NULL DEFAULT '{}',
    "created_at"      TIMESTAMP(6) NOT NULL DEFAULT now(),

    CONSTRAINT "control_test_review_logs_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "control_test_review_logs_tenant_id_execution_id_idx"
    ON "control_test_review_logs"("tenant_id", "execution_id");

CREATE INDEX "control_test_review_logs_tenant_id_created_at_idx"
    ON "control_test_review_logs"("tenant_id", "created_at");

ALTER TABLE "control_test_review_logs"
    ADD CONSTRAINT "control_test_review_logs_tenant_id_fkey"
        FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "control_test_review_logs"
    ADD CONSTRAINT "control_test_review_logs_execution_id_fkey"
        FOREIGN KEY ("execution_id") REFERENCES "control_test_executions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "control_test_review_logs"
    ADD CONSTRAINT "control_test_review_logs_actor_id_fkey"
        FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
