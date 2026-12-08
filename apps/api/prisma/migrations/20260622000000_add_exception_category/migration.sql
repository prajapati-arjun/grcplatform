-- Migration: 20260622000000_add_exception_category
-- Adds optional free-text category field to exceptions table.
-- Category is used to group exceptions within a type (e.g. "Access Control"
-- within TECHNICAL exceptions) for filtering and reporting.

ALTER TABLE "exceptions"
  ADD COLUMN IF NOT EXISTS "category" TEXT;
