/**
 * Readiness evaluation, extracted so it can be unit-tested without HTTP.
 *
 * Rules (AC-P1 6):
 *  - Not ready when PostgreSQL is unreachable or unconfigured.
 *  - Not ready when the migration bookkeeping table is missing/empty (a serving
 *    app with an un-migrated schema is a deploy bug, not "ready").
 *  - The result carries status flags and latencies only — never configuration
 *    values, hostnames or versions.
 */
export interface ReadinessChecks {
  database: { ok: boolean; latencyMs: number }
  migrations: { ok: boolean; latencyMs: number }
}

export interface ReadinessResult {
  status: 'ready' | 'not_ready'
  checks: ReadinessChecks
  httpStatus: 200 | 503
}

export interface ReadinessProbeInput {
  database: { ok: boolean; latencyMs: number }
  /** Number of recorded migrations; undefined when the bookkeeping is unreadable. */
  recordedMigrations?: number | undefined
}

export function evaluateReadiness(input: ReadinessProbeInput): ReadinessResult {
  const migrationsOk = input.database.ok && (input.recordedMigrations ?? 0) > 0
  const checks: ReadinessChecks = {
    database: { ok: input.database.ok, latencyMs: input.database.latencyMs },
    migrations: { ok: migrationsOk, latencyMs: 0 },
  }
  const ready = checks.database.ok && checks.migrations.ok
  return { status: ready ? 'ready' : 'not_ready', checks, httpStatus: ready ? 200 : 503 }
}
