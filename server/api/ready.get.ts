/**
 * Readiness probe: 200 only when every required dependency responds.
 *
 * Phase 1 requirements (AC-P1 6):
 *  - PostgreSQL unreachable/unconfigured → 503 with `status: "not_ready"`.
 *  - Migrations not applied → 503 (serving with an old schema is a deploy bug).
 *  - Body contains status flags and latency only: no hostnames, DSNs, versions
 *    or other configuration values.
 */
import { getAppConfig } from '../utils/config'
import { getDatabaseHandle, pingDatabase } from '../utils/db'
import { evaluateReadiness } from '../utils/readiness'

export default defineEventHandler(async (event) => {
  const config = getAppConfig()
  const database = await pingDatabase(config)

  let recordedMigrations: number | undefined
  if (database.ok) {
    try {
      const { pool } = getDatabaseHandle(config)
      const result = await pool.query<{ count: string }>(
        `select count(*)::text as count from drizzle.__drizzle_migrations`,
      )
      recordedMigrations = Number(result.rows[0]?.count ?? 0)
    } catch {
      recordedMigrations = undefined
    }
  }

  const result = evaluateReadiness({ database, recordedMigrations })
  setResponseStatus(event, result.httpStatus)
  return { status: result.status, checks: result.checks }
})
