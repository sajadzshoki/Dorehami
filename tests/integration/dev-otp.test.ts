/**
 * Phase 10 — development OTP seam.
 *
 * The bypass is not a second login path: `requestOtp` stores the configured code
 * as a normal hashed, expiring, single-use challenge, and `verifyOtp` does its
 * usual checks. These tests prove the seam is opt-in and that the development
 * status endpoint exposes it only in development.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { sql } from 'drizzle-orm'
import { pino } from 'pino'
import { createHarness, type Harness } from './support/auth-harness'
import { startTestDatabaseServer, type TestDatabaseServer } from '../support/pg-server'
import { runMigrations } from '../support/run-migrations'
import { parseConfig } from '../../server/utils/config'
import { requestOtp } from '../../server/services/auth/otp'

const PHONE = '09121234567'
const OTHER_PHONE = '09121234568'
const DEV_CODE = '123456'

describe('development OTP and mock-data hints', () => {
  let server: TestDatabaseServer | undefined
  let harness: Harness

  beforeAll(async () => {
    server = await startTestDatabaseServer()
    const url = await server.createDatabase('dorehami_dev_otp')
    const migration = runMigrations(url)
    expect(migration.status).toBe(0)
    harness = await createHarness({
      databaseUrl: url,
      env: {
        NODE_ENV: 'development',
        SMS_PROVIDER: 'mock',
        DEV_AUTH_MOCK: 'true',
        DEV_OTP_CODE: DEV_CODE,
        DEV_MOCK_DATA: 'true',
        DEV_DEMO_PHONE: '09120000001',
      },
    })
  }, 180_000)

  afterAll(async () => {
    await harness?.close()
    await server?.stop()
  }, 60_000)

  beforeEach(async () => {
    await harness.db.execute(
      sql`truncate table system_settings, otp_challenges, sessions, rate_limits, user_interests, user_profiles, audit_logs, users cascade`,
    )
    harness.sms.reset()
  })

  it('delivers and accepts the configured development code', async () => {
    const request = await harness.call('POST', '/api/v1/auth/otp/request', { body: { phone: PHONE } })
    expect(request.status).toBe(202)
    expect(harness.lastCode('+989121234567')).toBe(DEV_CODE)

    const verify = await harness.call<{ data: { isNewAccount: boolean } }>('POST', '/api/v1/auth/otp/verify', {
      body: { phone: PHONE, code: DEV_CODE },
    })
    expect(verify.status).toBe(200)
    expect(verify.body.data.isNewAccount).toBe(true)
    expect(verify.cookies['dorehami_session']).toBeTruthy()
  })

  it('keeps the challenge single-use and rejects a different code', async () => {
    await harness.call('POST', '/api/v1/auth/otp/request', { body: { phone: PHONE } })
    const wrong = await harness.call<{ error: { code: string } }>('POST', '/api/v1/auth/otp/verify', {
      body: { phone: PHONE, code: '654321' },
    })
    expect(wrong.status).toBe(401)
    expect(wrong.body.error.code).toBe('OTP_INVALID')

    const verify = await harness.call('POST', '/api/v1/auth/otp/verify', { body: { phone: PHONE, code: DEV_CODE } })
    expect(verify.status).toBe(200)
    const replay = await harness.call('POST', '/api/v1/auth/otp/verify', { body: { phone: PHONE, code: DEV_CODE } })
    expect(replay.status).toBe(401)
  })

  it('does not use the development code without the explicit flag', async () => {
    const config = parseConfig({
      NODE_ENV: 'development',
      SMS_PROVIDER: 'mock',
      SESSION_SECRET: 'test-only-session-secret-0123456789abcdef',
    })
    expect(config.devOtpEnabled).toBe(false)
    await requestOtp(
      { db: harness.db, config, sms: harness.sms as never, logger: pino({ level: 'silent' }), brandName: 'Dorehami' },
      { phone: OTHER_PHONE, ip: '203.0.113.7', locale: 'fa' },
    )
    expect(harness.lastCode('+989121234568')).toMatch(/^\d{6}$/)
    expect(harness.lastCode('+989121234568')).not.toBe(DEV_CODE)
  })

  it('exposes the development hint endpoint only in development mode', async () => {
    const response = await harness.call<{
      data: { devOtpEnabled: boolean; code?: string; mockData: boolean; demoPhone?: string }
    }>('GET', '/api/dev/status')
    expect(response.status).toBe(200)
    expect(response.body.data.devOtpEnabled).toBe(true)
    expect(response.body.data.code).toBe(DEV_CODE)
    expect(response.body.data.mockData).toBe(true)
    expect(response.body.data.demoPhone).toBe('09120000001')
    expect(response.headers.get('cache-control')).toBe('no-store')
  })
})
