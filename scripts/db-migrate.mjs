#!/usr/bin/env node
/**
 * Versioned migration runner — the production path.
 *
 *   node scripts/db-migrate.mjs            apply all pending migrations
 *   node scripts/db-migrate.mjs --dry-run  list pending migrations, change nothing
 *
 * Plain ESM/JavaScript on purpose: the runtime image contains production
 * dependencies only (no TypeScript tooling), so this file must run with nothing
 * but `node`, `pg` and `drizzle-orm`.
 *
 * Guarantees (ADR-0004, AC-P1 8):
 *  - A session-level advisory lock serialises concurrent deploys.
 *  - Drizzle's migrator applies all pending migrations inside ONE transaction and
 *    records a migration only after its statements succeed; a failure therefore
 *    rolls back completely and leaves the bookkeeping unchanged.
 *  - Exit codes: 0 = up to date, 1 = migration failed (deploy must halt), 2 = misconfiguration.
 *  - The connection string is never printed.
 */
import { readMigrationFiles } from 'drizzle-orm/migrator'
import { migrate } from 'drizzle-orm/node-postgres/migrator'
import { drizzle } from 'drizzle-orm/node-postgres'
import pg from 'pg'

const MIGRATIONS_SCHEMA = 'drizzle'
const MIGRATIONS_TABLE = '__drizzle_migrations'
const LOCK_KEY = 202610141 // stable advisory-lock id for Dorehami migrations
const MIGRATIONS_FOLDER = process.env.DOREHAMI_MIGRATIONS_DIR ?? new URL('../db/migrations', import.meta.url).pathname
const dryRun = process.argv.includes('--dry-run')

function fail(message, code) {
  console.error(message)
  process.exit(code)
}

async function main() {
  const connectionString = process.env.DATABASE_URL
  if (!connectionString) fail('DATABASE_URL is required to run migrations.', 2)
  if (!/^postgres(ql)?:\/\//.test(connectionString)) {
    fail('DATABASE_URL must be a postgres:// or postgresql:// connection string.', 2)
  }

  const pool = new pg.Pool({
    connectionString,
    max: 1,
    ssl: process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: true } : undefined,
    connectionTimeoutMillis: 10_000,
  })
  const db = drizzle({ client: pool })

  try {
    await pool.query(`CREATE SCHEMA IF NOT EXISTS ${MIGRATIONS_SCHEMA}`)
    await pool.query(
      `CREATE TABLE IF NOT EXISTS ${MIGRATIONS_SCHEMA}.${MIGRATIONS_TABLE} (
         id SERIAL PRIMARY KEY, hash text NOT NULL, created_at bigint
       )`,
    )
    const applied = await pool.query(
      `select created_at from ${MIGRATIONS_SCHEMA}.${MIGRATIONS_TABLE} order by created_at`,
    )
    const lastApplied = applied.rows.at(-1)
    const files = readMigrationFiles({ migrationsFolder: MIGRATIONS_FOLDER })
    const pending = files.filter((file) => !lastApplied || Number(lastApplied.created_at) < file.folderMillis)

    if (dryRun) {
      console.log(JSON.stringify({ mode: 'dry-run', applied: applied.rowCount, pending: pending.length }))
      return 0
    }

    await pool.query('SELECT pg_advisory_lock($1)', [LOCK_KEY])
    try {
      await migrate(db, {
        migrationsFolder: MIGRATIONS_FOLDER,
        migrationsSchema: MIGRATIONS_SCHEMA,
        migrationsTable: MIGRATIONS_TABLE,
      })
    } finally {
      await pool.query('SELECT pg_advisory_unlock($1)', [LOCK_KEY]).catch(() => undefined)
    }

    const after = await pool.query(`select count(*)::text as count from ${MIGRATIONS_SCHEMA}.${MIGRATIONS_TABLE}`)
    console.log(
      JSON.stringify({ ok: true, appliedBefore: applied.rowCount, appliedNow: Number(after.rows[0]?.count ?? 0) }),
    )
    return 0
  } finally {
    await pool.end().catch(() => undefined)
  }
}

main()
  .then((code) => process.exit(code))
  .catch((error) => {
    console.error('Migration failed; deploy must halt and be recovered per docs/operations/MIGRATIONS.md')
    console.error(error instanceof Error ? error.message : String(error))
    process.exit(1)
  })
