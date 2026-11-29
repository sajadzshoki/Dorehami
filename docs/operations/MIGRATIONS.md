# Database Migrations — as built (Phase 1)

Companion to ADR-0004 (decision) — this file describes what actually exists and
what was verified. Anything not marked verified was not executed.

## 1. Mechanics

| Aspect | As built | Verified |
|---|---|---|
| Tool | `drizzle-kit` generates; `drizzle-orm`'s migrator applies | yes |
| Generation | `pnpm db:generate` diffs `db/schema.ts` against the snapshots in `db/migrations/meta` | yes (`drizzle-kit check` clean) |
| Application | `node scripts/db-migrate.mjs` — plain JavaScript so it runs in the production image, which has no TypeScript tooling | yes |
| Ordering | `db/migrations/meta/_journal.json` (`folderMillis`) | yes |
| Bookkeeping | `drizzle.__drizzle_migrations` inside the `drizzle` schema | yes |
| Transactions | Drizzle wraps **all pending migrations of one run in a single transaction**; the bookkeeping row is inserted after that migration's statements succeed | yes (drill below) |
| Concurrency | Session advisory lock `pg_advisory_lock(202610141)` around the run | implemented; concurrent-deploy behaviour not exercised |
| Exit codes | `0` up to date · `1` migration failed (deploy halts) · `2` misconfiguration | yes |
| Dry run | `pnpm db:migrate -- --dry-run` prints the pending count | yes |
| Status | `pnpm db:status` compares recorded vs on-disk, exits 1 when pending | yes |

Phase 1 contains exactly one migration, `0000_foundation.sql`, which creates the
framework table `app_meta` — **no product entities** (AC-P1 12).

## 2. Deployment sequence (as designed, tested on a scratch stack, not on a VPS)

```bash
# 1. migrate with the NEW image, before the new app version takes traffic
docker compose -f compose.yaml -f compose.prod.yaml run --rm migrate
# 2. only if step 1 exited 0, roll the app
docker compose -f compose.yaml -f compose.prod.yaml up -d app
# 3. readiness must be 200 before the proxy sends traffic
curl -fsS http://127.0.0.1:3000/api/ready
```

On exit code `1` the deploy **stops**; the previous app version keeps serving
because its container was never replaced.

## 3. Failure behaviour — verified drill (AC-P1 8, E-4)

Automated by `tests/integration/migrations.test.ts` against a scratch PostgreSQL
18.6 cluster. The drill applies a deliberately failing migration
(`CREATE TABLE` → duplicate `INSERT` → unique violation) and asserts:

1. the command exits **1** and prints `Migration failed`;
2. the partial table does **not** exist (transactional rollback);
3. the failed migration is **not** recorded: `__drizzle_migrations` still holds
   only the baseline row;
4. the previously applied schema (`app_meta` + baseline value) is still readable,
   i.e. the old version can keep serving;
5. re-running with the fixed migration applies it and records it exactly once;
6. a further re-run is a no-op (`appliedNow` unchanged) — idempotent.

## 4. Recovery procedure

**A. Forward fix (preferred).** Correct the offending migration file only if it
has never reached production; otherwise add a new migration that repairs the
state. Re-run `pnpm db:migrate`. Because the failed run recorded nothing, the
retry starts from the last good state.

**B. Restore (when data was damaged).**

```bash
docker compose ... stop app                       # stop the new version
# restore the most recent verified backup into a scratch database first
psql "$DATABASE_URL" -c 'select 1'                # sanity: connection works
pg_restore --clean --if-exists --no-owner -d "$RESTORE_URL" backup.dump
# verify row counts/app_meta, then point the app at the restored database
docker compose ... up -d app
curl -fsS http://127.0.0.1:3000/api/ready
```

The backup/restore path itself is exercised in Phase 9's deployment work; in
Phase 1 only dump/restore of the schema-bearing database was demonstrated on a
scratch instance (PG 17.11 and 18.6).

**C. Never** delete rows from `drizzle.__drizzle_migrations` to "retry" a
migration: that re-runs already-applied statements against live data.

## 5. Rules for future migrations

1. One logical change per migration; generated SQL is reviewed before commit.
2. Migrations must be safe to run while the previous app version is serving
   (additive first, destructive in a later release).
3. Any migration ≥ a few seconds must be assessed for lock impact; note it in the
   PR description.
4. No product-domain tables may be added without the corresponding phase change.
5. `pnpm db:check` and `pnpm test:integration` must pass; CI runs both.

## Phase 7 migration (0005)

`0005_organizer_admin.sql` is additive: it adds organizer verification/suspension
columns and the `system_settings` table. It was generated with
`npx drizzle-kit generate --name organizer_admin`, checked with
`npx drizzle-kit check`, and applied by `scripts/db-migrate.mjs` in the integration
suite (including the empty-database and retry drills). Rollback is not a DDL-down
path per the project policy: restore from the pre-migration backup and roll the
application back. `system_settings` holds no secrets, so a restore does not involve
credential rotation.


## Restore branch (Phase 9)

If a migration must be undone because the schema is genuinely inconsistent (not
merely a bad application release), do not edit `drizzle.__drizzle_migrations` by
hand. Stop the app, restore the last verified dump into the existing database with
`scripts/db-restore.sh`, then run `node scripts/db-migrate.mjs` for anything newer
than the dump. The restore script verifies the dump checksum and runs in one
transaction. See `BACKUP-AND-RESTORE.md` and `DISASTER-RECOVERY.md`.

A plain application rollback by image digest does **not** restore the schema:
migrations are forward-only and expand/contract must keep the previous release
compatible.
