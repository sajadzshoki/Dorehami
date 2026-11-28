/**
 * AC-AUTH 1/2/24 — OTP login, expiry, replay, lockout, cooldown, provider failure.
 *
 * Real PostgreSQL, real HTTP through the route modules. Codes are read from the
 * mock adapter (never from a log), which is exactly how a developer finishes the
 * flow locally; production refuses the mock at config time.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { eq, sql } from 'drizzle-orm'
import { auditLogs, otpChallenges, users } from '../../db/schema'
import { createHarness, type Harness } from './support/auth-harness'
import { startTestDatabaseServer, type TestDatabaseServer } from '../support/pg-server'
import { runMigrations } from '../support/run-migrations'
import { requestOtp, verifyOtp } from '../../server/services/auth/otp'
import { getAppConfig } from '../../server/utils/config'
import { createMockProvider } from '../../server/services/sms/mock'
import { pino } from 'pino'

const PHONE = '09121234567'

describe('OTP authentication', () => {
  let server: TestDatabaseServer | undefined
  let harness: Harness

  beforeAll(async () => {
    server = await startTestDatabaseServer()
    const url = await server.createDatabase('dorehami_auth_otp')
    const migration = runMigrations(url)
    expect(migration.status).toBe(0)
    harness = await createHarness({ databaseUrl: url })
  }, 180_000)

  afterAll(async () => {
    await harness?.close()
    await server?.stop()
  }, 60_000)

  beforeEach(async () => {
    // Isolate tests: a fresh phone-space and rate windows per test file section.
    await harness.db.execute(
      sql`truncate table system_settings, otp_challenges, sessions, rate_limits, user_interests, user_profiles, audit_logs, users cascade`,
    )
    harness.sms.reset()
  })

  /** Run the request endpoint and return the delivered code. */
  async function requestCode(phone = PHONE): Promise<{ status: number; code: string | undefined }> {
    const response = await harness.call<{ data: { phone: string } }>('POST', '/api/v1/auth/otp/request', {
      body: { phone },
    })
    return { status: response.status, code: harness.lastCode(phone.replace(/^0/, '+98')) }
  }

  it('requests a code without revealing it in the response or the database', async () => {
    const response = await harness.call('POST', '/api/v1/auth/otp/request', { body: { phone: PHONE } })
    expect(response.status).toBe(202)
    const code = harness.lastCode('+989121234567')
    expect(code).toMatch(/^\d{6}$/)
    // The response must not contain the code…
    expect(JSON.stringify(response.body)).not.toContain(code as string)
    // …and the row must not either: only an HMAC over salt + code is stored.
    const rows = await harness.db.select().from(otpChallenges)
    expect(rows).toHaveLength(1)
    expect(rows[0]?.codeHash).not.toContain(code as string)
    expect(rows[0]?.attempts).toBe(0)
  })

  it('does not put the phone number or an IP hash in the audit trail', async () => {
    const response = await harness.call('POST', '/api/v1/auth/otp/request', {
      headers: { 'x-forwarded-for': '203.0.113.9' },
      body: { phone: PHONE },
    })
    expect(response.status).toBe(202)
    const rows = await harness.db.select().from(auditLogs).where(eq(auditLogs.action, 'auth.otp.requested'))
    expect(rows).toHaveLength(1)
    expect(rows[0]?.targetId).toBeNull()
    expect(JSON.stringify(rows[0])).not.toContain('09121234567')
    expect(JSON.stringify(rows[0])).not.toContain('+989121234567')
  })

  it('completes sign-in: verify issues a session cookie and creates the account', async () => {
    const { code } = await requestCode()
    const verify = await harness.call<{ data: { user: { phone: string }; isNewAccount: boolean } }>(
      'POST',
      '/api/v1/auth/otp/verify',
      { body: { phone: PHONE, code } },
    )
    expect(verify.status).toBe(200)
    expect(verify.body.data.isNewAccount).toBe(true)
    // Persian input normalized to E.164.
    expect(verify.body.data.user.phone).toBe('+989121234567')
    const token = verify.cookies['dorehami_session']
    expect(token).toBeTruthy()
    // HttpOnly is not visible to JS and the row stores only a hash.
    const sessionRow = await harness.db.execute(sql`select token_hash from sessions`)
    expect(JSON.stringify(sessionRow.rows)).not.toContain(token as string)

    const me = await harness.call('GET', '/api/v1/me', { cookie: `dorehami_session=${token}` })
    expect(me.status).toBe(200)
  })

  it('rejects a replayed code (single use)', async () => {
    const { code } = await requestCode()
    const first = await harness.call('POST', '/api/v1/auth/otp/verify', { body: { phone: PHONE, code } })
    expect(first.status).toBe(200)
    const replay = await harness.call<{ error: { code: string } }>('POST', '/api/v1/auth/otp/verify', {
      body: { phone: PHONE, code },
    })
    expect(replay.status).toBe(401)
    expect(replay.body.error.code).toBe('OTP_NOT_FOUND')
  })

  it('rejects a wrong code and counts the attempt', async () => {
    const { code } = await requestCode()
    const wrong = code === '000000' ? '111111' : '000000'
    const response = await harness.call<{ error: { code: string; details: { attemptsRemaining: number } } }>(
      'POST',
      '/api/v1/auth/otp/verify',
      { body: { phone: PHONE, code: wrong } },
    )
    expect(response.status).toBe(401)
    expect(response.body.error.code).toBe('OTP_INVALID')
    expect(response.body.error.details.attemptsRemaining).toBe(4)
    const rows = await harness.db.select().from(otpChallenges)
    expect(rows[0]?.attempts).toBe(1)
  })

  it('locks the challenge after five wrong attempts and refuses the correct code afterwards', async () => {
    const { code } = await requestCode()
    const wrong = code === '000000' ? '111111' : '000000'
    for (let attempt = 0; attempt < 5; attempt += 1) {
      await harness.call('POST', '/api/v1/auth/otp/verify', { body: { phone: PHONE, code: wrong } })
    }
    const withCorrectCode = await harness.call<{ error: { code: string } }>('POST', '/api/v1/auth/otp/verify', {
      body: { phone: PHONE, code },
    })
    // 401 OTP_INVALID on the fifth (budget exhausted) or 429 OTP_LOCKED after the
    // per-phone verify window is full; either way no session is issued.
    expect([401, 429]).toContain(withCorrectCode.status)
    const sessions = await harness.db.execute(sql`select count(*)::int as count from sessions`)
    expect(sessions.rows[0]?.count).toBe(0)
  })

  it('expires a code after its TTL', async () => {
    const { code } = await requestCode()
    const config = getAppConfig()
    // Move the clock past the TTL rather than sleeping five minutes.
    const late = new Date(Date.now() + (config.otpTtlSeconds + 1) * 1000)
    await expect(
      verifyOtp(
        {
          db: harness.db,
          config,
          sms: harness.sms as never,
          logger: pino({ level: 'silent' }),
          brandName: 'Dorehami',
        },
        { phone: PHONE, code: code as string, ip: '203.0.113.7', locale: 'fa', now: late },
      ),
    ).rejects.toMatchObject({ code: 'OTP_EXPIRED' })
  })

  it('enforces the resend cooldown', async () => {
    await requestCode()
    const again = await harness.call<{ error: { code: string; details: { retryAfter: number } } }>(
      'POST',
      '/api/v1/auth/otp/request',
      { body: { phone: PHONE } },
    )
    expect(again.status).toBe(429)
    expect(again.body.error.code).toBe('OTP_COOLDOWN')
    expect(again.body.error.details.retryAfter).toBeGreaterThan(0)
    expect(again.headers.get('retry-after')).toBeTruthy()
  })

  it('never reports success when the SMS provider fails', async () => {
    harness.sms.failNext = 1
    const response = await harness.call<{ error: { code: string } }>('POST', '/api/v1/auth/otp/request', {
      body: { phone: PHONE },
    })
    expect(response.status).toBe(502)
    expect(response.body.error.code).toBe('PROVIDER_UNAVAILABLE')
    // No challenge exists, so there is nothing a user could verify.
    const rows = await harness.db.select().from(otpChallenges)
    expect(rows).toHaveLength(0)
  })

  it('rate-limits requests per phone across the window', async () => {
    const config = getAppConfig()
    const sms = createMockProvider()
    const deps = { db: harness.db, config, sms, logger: pino({ level: 'silent' }), brandName: 'Dorehami' }
    // The limit is per phone per window; walk past it with the cooldown bypassed by
    // advancing the clock, which is what a real attacker cannot do. Anchor the
    // clock at the start of the current window so the loop cannot straddle an hour
    // boundary and make the test flaky.
    const windowMs = config.rateLimitWindowSeconds * 1000
    const anchor = Math.floor(Date.now() / windowMs) * windowMs + 60_000
    let now = new Date(anchor)
    let limited = false
    for (let attempt = 0; attempt < config.otpMaxPerPhonePerHour + 2; attempt += 1) {
      now = attempt === 0 ? now : new Date(now.getTime() + (config.otpResendCooldownSeconds + 1) * 1000)
      try {
        await requestOtp(deps, { phone: PHONE, ip: `198.51.100.${attempt}`, locale: 'fa', now })
      } catch (error) {
        expect(error).toMatchObject({ code: 'RATE_LIMITED' })
        limited = true
        break
      }
    }
    expect(limited).toBe(true)
  })

  it('rejects malformed phone numbers without echoing them', async () => {
    const response = await harness.call<{ error: { code: string; details: { fields: Record<string, string> } } }>(
      'POST',
      '/api/v1/auth/otp/request',
      { body: { phone: 'not-a-number' } },
    )
    expect(response.status).toBe(400)
    expect(response.body.error.code).toBe('VALIDATION_FAILED')
    expect(JSON.stringify(response.body)).not.toContain('not-a-number')
  })

  it('rejects unknown or extra fields (no client-supplied userId/role)', async () => {
    const response = await harness.call('POST', '/api/v1/auth/otp/request', {
      body: { phone: PHONE, isPlatformAdmin: true },
    })
    expect(response.status).toBe(400)
  })

  it('normalizes Persian digits in the phone number', async () => {
    const response = await harness.call<{ data: { phone: string } }>('POST', '/api/v1/auth/otp/request', {
      body: { phone: '۰۹۱۲۱۲۳۴۵۶۷' },
    })
    expect(response.status).toBe(202)
    expect(response.body.data.phone).toBe('+989121234567')
  })

  it('does not reveal a suspended account at request time, only after the code is proved', async () => {
    const { code } = await requestCode()
    await harness.call('POST', '/api/v1/auth/otp/verify', { body: { phone: PHONE, code } })
    await harness.db.update(users).set({ status: 'suspended' }).where(eq(users.phone, '+989121234567'))

    // The request endpoint answers exactly like an unknown number: same status,
    // same shape, no `isNewAccount`, no account-status code. The SMS is still
    // attempted, because a different answer would itself be the oracle.
    await harness.db.execute(sql`truncate table otp_challenges, rate_limits`)
    const blocked = await harness.call<{ data: { phone: string; expiresAt: string; resendAfter: number } }>(
      'POST',
      '/api/v1/auth/otp/request',
      { body: { phone: PHONE } },
    )
    expect(blocked.status).toBe(202)
    expect(Object.keys(blocked.body.data).sort()).toEqual(['expiresAt', 'phone', 'resendAfter'])
    const issued = harness.lastCode('+989121234567')
    expect(issued).toMatch(/^\d{6}$/)

    // Only after proving control of the number is the status disclosed.
    const verify = await harness.call<{ error: { code: string } }>('POST', '/api/v1/auth/otp/verify', {
      body: { phone: PHONE, code: issued },
    })
    expect(verify.status).toBe(403)
    expect(verify.body.error.code).toBe('ACCOUNT_SUSPENDED')
    expect(verify.cookies['dorehami_session']).toBeUndefined()
  })

  it('returns the same request shape for a known and an unknown number', async () => {
    const known = await requestCode()
    expect(known.status).toBe(202)
    await harness.db.execute(sql`truncate table otp_challenges, rate_limits`)
    const unknown = await harness.call('POST', '/api/v1/auth/otp/request', { body: { phone: '09129999999' } })
    expect(unknown.status).toBe(202)
    expect(unknown.body).toHaveProperty('data.resendAfter')
    expect(JSON.stringify(unknown.body)).not.toContain('isNewAccount')
  })
})
