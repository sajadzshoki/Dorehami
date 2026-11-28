-- Phase 1 technical migration 0000 (no product/domain entities).
--
-- Purpose: prove the versioned migration path works end-to-end (apply from
-- empty, apply over previous state, detect failure, recover) without inventing
-- product schema. It creates only framework bookkeeping.
--
-- The migrator wraps each file in a transaction and records it in
-- drizzle."__drizzle_migrations" ONLY after the whole file succeeds, so an
-- induced failure below — or in any future migration — leaves the bookkeeping
-- table unchanged (see docs/operations/MIGRATIONS.md and AC-P1 8).

CREATE TABLE IF NOT EXISTS app_meta (
  key         text PRIMARY KEY,
  value       text NOT NULL,
  updated_at  timestamptz NOT NULL DEFAULT now()
);

INSERT INTO app_meta (key, value)
VALUES ('schema_baseline', 'phase-1-foundation')
ON CONFLICT (key) DO NOTHING;

COMMENT ON TABLE app_meta IS
  'Framework/deployment bookkeeping only. Never store product data or personal data here.';
