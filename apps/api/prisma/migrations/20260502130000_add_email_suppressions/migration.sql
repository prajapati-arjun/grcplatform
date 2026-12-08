-- Email suppression list (T2)
-- Idempotent migration: safe to re-run if a previous attempt was
-- partially applied. Citext is intentionally NOT used (extension is
-- not enabled in this database) — we get case-insensitive uniqueness
-- via TEXT + a LOWER(email) unique index, and the service layer
-- lower-cases all writes before insert.
--
-- No RLS is attached: bounce / complaint suppressions must be
-- platform-wide (a hard bounce on tenant A's send must protect
-- sender reputation across every tenant). The service layer enforces
-- the per-tenant read / delete scoping for `manual_unsubscribe` rows.

CREATE TABLE IF NOT EXISTS "email_suppressions" (
  "id"         UUID         NOT NULL DEFAULT gen_random_uuid(),
  "tenant_id"  UUID,
  "email"      TEXT         NOT NULL,
  "reason"     TEXT         NOT NULL,
  "details"    JSONB,
  "created_at" TIMESTAMP(6) NOT NULL DEFAULT NOW(),
  CONSTRAINT "email_suppressions_pkey" PRIMARY KEY ("id")
);

-- Case-insensitive unique constraint on email. The service layer
-- lowercases on write so this is also a literal uniqueness on
-- normalized data — the LOWER() index simply guarantees correctness
-- if a future caller forgets.
CREATE UNIQUE INDEX IF NOT EXISTS "email_suppressions_email_key"
  ON "email_suppressions" (LOWER("email"));

CREATE INDEX IF NOT EXISTS "email_suppressions_tenant_id_idx"
  ON "email_suppressions" ("tenant_id");
