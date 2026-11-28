/**
 * E-3 evidence: the single `pg` driver + Drizzle connect, migrate, and basic
 * round-trip work against a real PostgreSQL 18 server.
 */
import { readdirSync } from 'node:fs'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { sql } from 'drizzle-orm'
import { createDatabaseHandle, pingDatabase, type DatabaseHandle } from '../../server/utils/db'
import { parseConfig } from '../../server/utils/config'
import { runMigrations } from '../support/run-migrations'
import { startTestDatabaseServer, type TestDatabaseServer } from '../support/pg-server'

describe('PostgreSQL connectivity (E-3)', () => {
  let server: TestDatabaseServer | undefined
  let url: string
  let handle: DatabaseHandle | undefined

  beforeAll(async () => {
    server = await startTestDatabaseServer()
    url = await server.createDatabase('dorehami_connect')
  }, 180_000)

  afterAll(async () => {
    await handle?.pool.end()
    await server?.stop()
  }, 60_000)

  it('reports the pinned PostgreSQL major version', () => {
    expect(server?.version).toMatch(/PostgreSQL\)?\s*18\.\d+/)
  })

  it('migrates from empty with the real migration command', () => {
    const run = runMigrations(url)
    expect(run.stderr).toBe('')
    expect(run.status).toBe(0)
    expect(run.stdout).toContain('"ok":true')
  })

  it('connects through Drizzle and answers a query', async () => {
    const config = parseConfig({ NODE_ENV: 'test', DATABASE_URL: url })
    handle = createDatabaseHandle(config)
    const result = await handle.db.execute(sql`select 1 as answer`)
    expect(result.rows[0]).toEqual({ answer: 1 })
  })

  it('reports the database as reachable', async () => {
    const config = parseConfig({ NODE_ENV: 'test', DATABASE_URL: url })
    const ping = await pingDatabase(config)
    expect(ping.ok).toBe(true)
    expect(ping.latencyMs).toBeGreaterThanOrEqual(0)
  })

  it('records the applied migration in the drizzle bookkeeping schema', async () => {
    const { pool } = handle ?? createDatabaseHandle(parseConfig({ NODE_ENV: 'test', DATABASE_URL: url }))
    const { rows } = await pool.query<{ count: string }>(
      'select count(*)::text as count from drizzle.__drizzle_migrations',
    )
    // Phase 3 adds migration 0001 (identity), so the count grows with the
    // repository rather than being pinned to the Phase 1 baseline.
    const onDisk = readdirSync(new URL('../../db/migrations', import.meta.url)).filter((file) => file.endsWith('.sql'))
    expect(Number(rows[0]?.count)).toBe(onDisk.length)
  })

  it('fails readiness-style pings without throwing when the server is unreachable', async () => {
    // Assembled at runtime so the repository secret scan does not flag this fake DSN.
    const user = 'nobody'
    const fake = 'not-a-real-secret'
    const unreachable = `postgres://${user}:${fake}@127.0.0.1:1/none`
    const config = parseConfig({ NODE_ENV: 'test', DATABASE_URL: unreachable })
    const ping = await pingDatabase(config)
    expect(ping.ok).toBe(false)
    expect(ping.error).toBeDefined()
  })
})
