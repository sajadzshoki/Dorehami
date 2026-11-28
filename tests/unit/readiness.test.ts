import { describe, expect, it } from 'vitest'
import { evaluateReadiness } from '../../server/utils/readiness'

describe('readiness evaluation', () => {
  it('is ready only when the database replies and migrations are recorded', () => {
    const result = evaluateReadiness({ database: { ok: true, latencyMs: 3 }, recordedMigrations: 1 })
    expect(result.status).toBe('ready')
    expect(result.httpStatus).toBe(200)
  })

  it('is not ready when the database is unreachable', () => {
    const result = evaluateReadiness({ database: { ok: false, latencyMs: 2 }, recordedMigrations: 1 })
    expect(result.status).toBe('not_ready')
    expect(result.httpStatus).toBe(503)
    expect(result.checks.migrations.ok).toBe(false)
  })

  it('is not ready when migrations have never been applied', () => {
    const result = evaluateReadiness({ database: { ok: true, latencyMs: 1 }, recordedMigrations: 0 })
    expect(result.status).toBe('not_ready')
    expect(result.httpStatus).toBe(503)
  })

  it('is not ready when the bookkeeping table cannot be read', () => {
    const result = evaluateReadiness({ database: { ok: true, latencyMs: 1 }, recordedMigrations: undefined })
    expect(result.status).toBe('not_ready')
  })

  it('exposes only statuses and latencies (no configuration values)', () => {
    const result = evaluateReadiness({ database: { ok: true, latencyMs: 4 }, recordedMigrations: 2 })
    const serialized = JSON.stringify(result)
    expect(serialized).not.toMatch(/postgres:\/\//)
    expect(Object.keys(result)).toEqual(['status', 'checks', 'httpStatus'])
    expect(Object.keys(result.checks.database)).toEqual(['ok', 'latencyMs'])
  })
})
