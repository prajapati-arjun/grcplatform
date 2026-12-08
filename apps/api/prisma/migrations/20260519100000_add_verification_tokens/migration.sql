-- Verification tokens — used for the email-verify (signup) and
-- password-reset flows.
--
-- Design notes:
--   • Non-tenant-scoped on purpose. The token lookup happens BEFORE a
--     session exists (the user clicked a link in their inbox), so we
--     have no tenant context to filter on. Tenant identity is reached
--     transitively via user_id → users.id, and we never expose token
--     contents back to the user.
--   • The raw token is NEVER stored. We persist SHA-256(token) only.
--     On verify, we hash the inbound value and look up by `token_hash`.
--     A leaked DB row therefore cannot be used to claim an account.
--   • Tokens have a kind enum so the same table backs both EMAIL_VERIFY
--     (issued at signup) and PASSWORD_RESET (issued by forgot-password).
--   • `consumed_at` is set on first successful use. We keep the row for
--     audit/forensics; expired/consumed rows are purged by a periodic
--     job (see comments on the consumed_at index).
--
-- Idempotent: safe to re-run if a previous attempt partially applied.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'verification_token_kind') THEN
    CREATE TYPE "verification_token_kind" AS ENUM ('EMAIL_VERIFY', 'PASSWORD_RESET');
  END IF;
END
$$;

CREATE TABLE IF NOT EXISTS "verification_tokens" (
  "id"          UUID                       NOT NULL DEFAULT gen_random_uuid(),
  "user_id"     UUID                       NOT NULL,
  "kind"        "verification_token_kind"  NOT NULL,
  "token_hash"  TEXT                       NOT NULL,
  "expires_at"  TIMESTAMP(6)               NOT NULL,
  "consumed_at" TIMESTAMP(6),
  "created_at"  TIMESTAMP(6)               NOT NULL DEFAULT NOW(),
  CONSTRAINT "verification_tokens_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "verification_tokens_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- Unique on the hashed token. Collision probability for SHA-256 over
-- 32-byte random input is effectively zero, but the UNIQUE constraint
-- makes a duplicate attempt fail loudly instead of silently overwriting.
CREATE UNIQUE INDEX IF NOT EXISTS "verification_tokens_token_hash_key"
  ON "verification_tokens" ("token_hash");

-- Lookup by (user_id, kind) covers the "do they already have a pending
-- token of this kind?" check we run before issuing a new one — used to
-- invalidate stale tokens on a resend.
CREATE INDEX IF NOT EXISTS "verification_tokens_user_id_kind_idx"
  ON "verification_tokens" ("user_id", "kind");

-- Index used by the purge job (DELETE WHERE consumed_at < now() - 30d
--   OR expires_at < now() - 30d). Partial index keeps it tiny.
CREATE INDEX IF NOT EXISTS "verification_tokens_purge_idx"
  ON "verification_tokens" ("expires_at")
  WHERE "consumed_at" IS NULL;
