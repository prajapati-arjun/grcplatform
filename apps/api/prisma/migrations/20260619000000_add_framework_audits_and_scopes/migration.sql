-- AlterTable
ALTER TABLE "tenant_frameworks" ADD COLUMN     "entities" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "next_audit_date" TIMESTAMP(6);

-- CreateTable
CREATE TABLE "framework_audits" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "framework_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "audit_type" TEXT NOT NULL DEFAULT 'internal',
    "audit_date" TIMESTAMP(6) NOT NULL,
    "observation_start" TIMESTAMP(6),
    "observation_end" TIMESTAMP(6),
    "entities" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "created_by_id" UUID,
    "created_at" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(6) NOT NULL,

    CONSTRAINT "framework_audits_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tenant_requirement_scopes" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "requirement_id" UUID NOT NULL,
    "is_in_scope" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(6) NOT NULL,

    CONSTRAINT "tenant_requirement_scopes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "framework_audits_tenant_id_idx" ON "framework_audits"("tenant_id");

-- CreateIndex
CREATE INDEX "framework_audits_framework_id_idx" ON "framework_audits"("framework_id");

-- CreateIndex
CREATE INDEX "tenant_requirement_scopes_tenant_id_idx" ON "tenant_requirement_scopes"("tenant_id");

-- CreateIndex
CREATE UNIQUE INDEX "tenant_requirement_scopes_tenant_id_requirement_id_key" ON "tenant_requirement_scopes"("tenant_id", "requirement_id");

-- AddForeignKey
ALTER TABLE "framework_audits" ADD CONSTRAINT "framework_audits_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "framework_audits" ADD CONSTRAINT "framework_audits_framework_id_fkey" FOREIGN KEY ("framework_id") REFERENCES "frameworks"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tenant_requirement_scopes" ADD CONSTRAINT "tenant_requirement_scopes_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tenant_requirement_scopes" ADD CONSTRAINT "tenant_requirement_scopes_requirement_id_fkey" FOREIGN KEY ("requirement_id") REFERENCES "requirements"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
