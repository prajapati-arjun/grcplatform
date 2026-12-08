-- Migration: add password_hash column to users
--
-- Context
-- ───────
-- Secureline launches for paying clients on 2026-04-25. Until then
-- the only live auth path was the passwordless dev bridge
-- (/api/v1/auth/dev/login) gated by ALLOW_DEV_AUTH_IN_PROD=true.
-- That flag is being flipped off in favour of real email+password
-- login, bcrypt-hashed server-side with a cost factor of 12.
--
-- Column is nullable so that existing Keycloak-federated users
-- (where external_id points to an IdP subject) continue to work
-- without a local password. Only locally-provisioned users — the
-- ones created via `provision-tenant.ts` or the Prisma seed — will
-- have a non-null hash and therefore be eligible for password login.
--
-- No backfill; existing rows (5 demo users from the seed) are
-- re-seeded with a bcrypt hash of "Demo123!" by seed.ts on next run.

ALTER TABLE "users"
  ADD COLUMN IF NOT EXISTS "password_hash" TEXT;
