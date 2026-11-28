/**
 * PostgreSQL pool + Drizzle client.
 *
 * One driver only: `pg` (ADR-0003, E-3). The pool is created lazily so that a
 * missing DATABASE_URL fails only when database access is actually attempted —
 * and readiness reports "not ready" instead of the process crashing at import.
 */
import { readFileSync } from 'node:fs'
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres'
import pg from 'pg'
import type { AppConfig } from './config'
import { getAppConfig } from './config'

export type Database = NodePgDatabase<Record<string, never>>

export interface DatabaseHandle {
  pool: pg.Pool
  db: Database
}

let handle: DatabaseHandle | undefined
/** The config the cached handle was built from; a different URL must not reuse it. */
let handleUrl: string | undefined

export class DatabaseNotConfiguredError extends Error {
  constructor() {
    super('DATABASE_URL is not configured; database-backed features are unavailable')
    this.name = 'DatabaseNotConfiguredError'
  }
}

export function createDatabaseHandle(config: AppConfig = getAppConfig()): DatabaseHandle {
  if (!config.databaseUrl) throw new DatabaseNotConfiguredError()
  const pool = new pg.Pool({
    connectionString: config.databaseUrl,
    max: config.databasePoolMax,
    ssl: config.databaseSsl
      ? {
          rejectUnauthorized: true,
          ...(config.databaseSslCaPath ? { ca: readFileSync(config.databaseSslCaPath, 'utf8') } : {}),
        }
      : undefined,
    // Fail fast instead of hanging a readiness probe.
    connectionTimeoutMillis: 5_000,
    idleTimeoutMillis: 30_000,
  })
  // A pool-level error must not take down the process (e.g. server restart).
  pool.on('error', () => {
    /* surfaced through readiness checks and request-level errors */
  })
  return { pool, db: drizzle({ client: pool }) }
}

export function getDatabaseHandle(config: AppConfig = getAppConfig()): DatabaseHandle {
  if (handle && handleUrl !== config.databaseUrl) {
    // Config changed (tests, or a reloaded process): never mix pools across URLs.
    void handle.pool.end().catch(() => undefined)
    handle = undefined
  }
  handle ??= createDatabaseHandle(config)
  handleUrl = config.databaseUrl
  return handle
}

export interface DatabasePing {
  ok: boolean
  latencyMs: number
  error?: string
}

/** Cheap connectivity probe used by readiness; never throws. */
export async function pingDatabase(config: AppConfig = getAppConfig()): Promise<DatabasePing> {
  const started = performance.now()
  try {
    const { pool } = getDatabaseHandle(config)
    await pool.query('select 1')
    return { ok: true, latencyMs: Math.round(performance.now() - started) }
  } catch (error) {
    return {
      ok: false,
      latencyMs: Math.round(performance.now() - started),
      // Message only: pg errors never include the connection password, but the
      // connection string itself is not logged anywhere.
      error: error instanceof Error ? error.message : 'unknown database error',
    }
  }
}

export async function closeDatabase(): Promise<void> {
  if (!handle) return
  await handle.pool.end()
  handle = undefined
  handleUrl = undefined
}

/** Schema migrations bookkeeping table (framework-level, no product entities). */
export const MIGRATIONS_TABLE = 'drizzle.__drizzle_migrations'

export interface PgError {
  code?: string
  constraint?: string
}

/**
 * PostgreSQL unique-violation helper.
 *
 * The database is the last line of defence for uniqueness (partial indexes for
 * active registrations, slug uniqueness); services translate the violation into
 * a stable API error instead of leaking SQL. `constraint` narrows the check when
 * a statement can violate more than one index.
 */
export function isUniqueViolation(error: unknown, constraint?: string): boolean {
  const pgError = error as PgError | undefined
  if (pgError?.code !== '23505') return false
  return constraint ? pgError.constraint === constraint : true
}

/**
 * A transaction handle used where a function is typed for the pool-bound
 * `Database`. Drizzle's transaction type is structurally compatible for the
 * statements these services run (select/insert/update/delete) but not assignable
 * because it lacks `transaction()` (nested transactions are not used). Casting
 * here keeps one signature for services that work both standalone and inside a
 * caller's transaction.
 */
export type DbTransaction = Parameters<Parameters<Database['transaction']>[0]>[0]
export function asDatabase(tx: DbTransaction): Database {
  return tx as unknown as Database
}
