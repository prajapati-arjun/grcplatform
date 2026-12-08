-- Migration: add per-user notification preferences
--
-- Context: user-level channel opt-in/out per event key
-- Idempotent: yes (uses IF NOT EXISTS guards)

CREATE TABLE IF NOT EXISTS "user_notification_preferences" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "tenant_id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "event_key" TEXT NOT NULL,
  "channels" JSONB NOT NULL DEFAULT '[]',
  "is_enabled" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "user_notification_preferences_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "user_notification_preferences_tenant_id_fkey"
    FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "user_notification_preferences_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "user_notification_preferences_tenant_id_user_id_event_key_key"
  ON "user_notification_preferences" ("tenant_id", "user_id", "event_key");

CREATE INDEX IF NOT EXISTS "user_notification_preferences_tenant_id_user_id_idx"
  ON "user_notification_preferences" ("tenant_id", "user_id");

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'get_current_tenant'
  ) THEN
    EXECUTE 'ALTER TABLE user_notification_preferences ENABLE ROW LEVEL SECURITY';
    EXECUTE 'ALTER TABLE user_notification_preferences FORCE ROW LEVEL SECURITY';
    EXECUTE 'DROP POLICY IF EXISTS tenant_isolation_select ON user_notification_preferences';
    EXECUTE 'CREATE POLICY tenant_isolation_select ON user_notification_preferences
             FOR SELECT USING (tenant_id = get_current_tenant())';
    EXECUTE 'DROP POLICY IF EXISTS tenant_isolation_insert ON user_notification_preferences';
    EXECUTE 'CREATE POLICY tenant_isolation_insert ON user_notification_preferences
             FOR INSERT WITH CHECK (tenant_id = get_current_tenant())';
    EXECUTE 'DROP POLICY IF EXISTS tenant_isolation_update ON user_notification_preferences';
    EXECUTE 'CREATE POLICY tenant_isolation_update ON user_notification_preferences
             FOR UPDATE USING (tenant_id = get_current_tenant())
             WITH CHECK (tenant_id = get_current_tenant())';
    EXECUTE 'DROP POLICY IF EXISTS tenant_isolation_delete ON user_notification_preferences';
    EXECUTE 'CREATE POLICY tenant_isolation_delete ON user_notification_preferences
             FOR DELETE USING (tenant_id = get_current_tenant())';
    RAISE NOTICE 'user_notification_preferences: tenant isolation policies installed';
  ELSE
    RAISE NOTICE 'get_current_tenant() not found — skipping RLS for user_notification_preferences';
  END IF;
END $$;
