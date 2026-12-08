-- Migration: add_asset_controls
-- Adds the asset_controls join table that links assets to controls,
-- completing the GRC traceability chain: Asset → Control → Risk.

CREATE TABLE IF NOT EXISTS "asset_controls" (
  "id"         UUID      NOT NULL DEFAULT gen_random_uuid(),
  "tenant_id"  UUID      NOT NULL,
  "asset_id"   UUID      NOT NULL,
  "control_id" UUID      NOT NULL,
  "linked_at"  TIMESTAMP(6) NOT NULL DEFAULT now(),
  "linked_by"  UUID      NOT NULL,

  CONSTRAINT "asset_controls_pkey"            PRIMARY KEY ("id"),
  CONSTRAINT "asset_controls_asset_id_fkey"   FOREIGN KEY ("asset_id")   REFERENCES "assets"("id")   ON DELETE CASCADE,
  CONSTRAINT "asset_controls_control_id_fkey" FOREIGN KEY ("control_id") REFERENCES "controls"("id") ON DELETE CASCADE,
  CONSTRAINT "asset_controls_tenant_id_fkey"  FOREIGN KEY ("tenant_id")  REFERENCES "tenants"("id")  ON DELETE CASCADE,
  CONSTRAINT "asset_controls_asset_control_unique" UNIQUE ("asset_id", "control_id")
);

CREATE INDEX IF NOT EXISTS "asset_controls_tenant_asset_idx"   ON "asset_controls" ("tenant_id", "asset_id");
CREATE INDEX IF NOT EXISTS "asset_controls_tenant_control_idx" ON "asset_controls" ("tenant_id", "control_id");

-- RLS policies (tenant isolation)
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'get_current_tenant') THEN
    ALTER TABLE "asset_controls" ENABLE ROW LEVEL SECURITY;

    DROP POLICY IF EXISTS "asset_controls_tenant_select" ON "asset_controls";
    CREATE POLICY "asset_controls_tenant_select" ON "asset_controls"
      FOR SELECT USING (tenant_id = get_current_tenant());

    DROP POLICY IF EXISTS "asset_controls_tenant_insert" ON "asset_controls";
    CREATE POLICY "asset_controls_tenant_insert" ON "asset_controls"
      FOR INSERT WITH CHECK (tenant_id = get_current_tenant());

    DROP POLICY IF EXISTS "asset_controls_tenant_delete" ON "asset_controls";
    CREATE POLICY "asset_controls_tenant_delete" ON "asset_controls"
      FOR DELETE USING (tenant_id = get_current_tenant());
  END IF;
END $$;
