-- Migration: add TOTP MFA columns to users
--
-- Context
-- ───────
-- Enterprise customers (and SOC 2) require a second factor on top of
-- email + password. We're shipping TOTP (RFC 6238) via authenticator
-- apps (Google Authenticator, 1Password, Authy, etc.) plus 10
-- bcrypt-hashed one-time recovery codes per user.
--
-- Storage notes
-- ─────────────
-- mfa_secret stores the AES-256-GCM ciphertext of the base32 TOTP
-- secret as JSONB:
--     { "ciphertext": "<base64>", "iv": "<base64>",
--       "authTag": "<base64>", "keyVersion": 1 }
--   The plaintext base32 string never lives at rest — same vault
--   pattern we use for cloud-connector credentials.
--
-- mfa_recovery_codes stores an array of 10 bcrypt hashes (cost 10):
--     ["$2b$10$...", "$2b$10$...", ...]
--   The plaintext codes are returned exactly once at setup. After
--   that they're match-only via bcrypt.compare. Each code is single-use
--   — when consumed, the matching hash is set to null in the array
--   and the row is rewritten.
--
-- mfa_enabled_at is the auth gate. NULL means MFA is not active for
-- the user (the row may have a half-completed setup but login still
-- accepts password-only). NOT NULL means every login MUST present a
-- TOTP code OR a recovery code after the password.
--
-- Idempotent: yes (uses IF NOT EXISTS guards).

ALTER TABLE "users"
  ADD COLUMN IF NOT EXISTS "mfa_enabled"         BOOLEAN     NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS "mfa_secret"          JSONB,
  ADD COLUMN IF NOT EXISTS "mfa_recovery_codes"  JSONB,
  ADD COLUMN IF NOT EXISTS "mfa_enabled_at"      TIMESTAMP(6);

-- No new RLS needed — `users` already has its tenant-isolation
-- policies (via user_tenants), and the MFA columns are scoped to
-- the user, not directly tenant-scoped.
