# ADR-0004: Database migration & schema-versioning strategy

- **Status:** **Accepted** (Phase 1 as built: versioned, transactional, drill verified)

## Context / problem
Schema must evolve safely on a production VPS with real registrations; rollbacks of data migrations are risky.

## Options considered
1. **Drizzle Kit generated, versioned, committed migrations; forward-only in production**, applied at deploy time as an explicit step; destructive changes via expand→migrate→contract across two releases.
2. Ad-hoc `push` to production — fast, unreviewable, forbidden.
3. Hand-written SQL only — full control, loses schema/type sync benefits.

## Decision
Option 1. Migrations are reviewed in PRs like code; each phase's implementation plan lists expected migrations; production deploys run migrations before app rollout with a pre-migration backup (DEPLOYMENT-AND-BACKUP-PLAN). Decide in Phase 1 whether `system_settings` survives (ERD note) and how migration execution ships under the no-custom-Dockerfile constraint (ADR-0018 open point).

## Failure & recovery behavior (added Phase 0.1)

- Migrations run as a **separate one-shot step/job before the new app version serves traffic** (ADR-0018 workflow), using a dedicated migration connection where feasible. The app must not start serving against a half-migrated schema: deploy order is backup → migrate → app rollout → smoke tests.
- Each Drizzle migration is applied in the order committed; PostgreSQL transactional DDL makes most migrations atomic, but any migration using non-transactional operations (e.g. `CREATE INDEX CONCURRENTLY`, certain enum changes) must be split, marked in review, and given an explicit manual recovery note in the migration PR.
- **On migration failure:** the job exits non-zero, deployment stops, the previous app version keeps serving (schema changes must be backward-compatible with it via expand/contract), and the operator either forward-fixes with a new migration or restores the pre-migration backup. Never edit an already-applied migration file; never mark migrations as applied by hand outside the documented Drizzle mechanism.
- **Recovery proof:** Phase 1 must demonstrate, on a throwaway database: apply-from-empty, apply-over-previous-version, induced failure leaves the previous version usable, and restore-from-backup. This is a Phase 1 acceptance item, not a launch-time discovery.

## Consequences
Reproducible environments, auditable schema history; discipline cost: no quick production schema edits, ever.

## Phase 1 as built (verified 2026-11-28)

Mechanisms actually implemented (see `docs/operations/MIGRATIONS.md` for the
operational detail):

- **Generation** by `drizzle-kit generate` from `db/schema.ts` into
  `db/migrations` with a committed `meta/_journal.json`; `drizzle-kit check`
  passes in CI.
- **Application** by `scripts/db-migrate.mjs` (plain ESM, production deps only),
  which is what the image's one-shot `migrate` service runs — the same file used
  in the drill, not a parallel code path.
- **Transactional bookkeeping:** a migration is recorded in
  `drizzle.__drizzle_migrations` only after its statements succeed; a failure
  rolls the whole run back and records nothing (verified).
- **Serialisation:** session advisory lock around the run.
- **Exit codes:** `1` on failure, which halts the deploy; `0` when up to date.
- **Phase 1 schema:** one framework migration (`app_meta`) and no product tables.

The failure drill (AC-P1 8 / E-4) is automated in
`tests/integration/migrations.test.ts` and was executed green: induced
mid-migration failure → non-zero exit, no partial DDL, no bookkeeping row,
previous schema still readable, fixed retry applies once, next run is a no-op.

**Status:** Accepted (was "Proposed"). The "expand/contract" policy and the
backup-restore rehearsal on a real VPS remain Phase 9 work.
