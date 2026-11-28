/**
 * AC-AUTH 3/4/5 — profiles, privacy, interests, sessions, password, deletion.
 *
 * Real PostgreSQL and real HTTP through the route modules. Every authorization
 * assertion is made from the *outside*: the only identity a request can carry is
 * the `dorehami_session` cookie, so "can B edit A?" is answered by sending B's
 * cookie and A's id in the body/path and expecting a refusal.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createHmac } from 'node:crypto'
import { eq, sql } from 'drizzle-orm'
import { auditLogs, users } from '../../db/schema'
import { cookieHeader, createHarness, type Harness } from './support/auth-harness'
import { startTestDatabaseServer, type TestDatabaseServer } from '../support/pg-server'
import { runMigrations } from '../support/run-migrations'
import { getAppConfig } from '../../server/utils/config'
import { sessionSecret } from '../../server/services/auth/sessions'
import { normalizePhone } from '../../server/services/auth/phone'
import type { SelfUser } from '../../server/services/auth/types'

const PHONE_A = '09121110001'
const PHONE_B = '09121110002'

interface SelfBody {
  data: SelfUser
}
interface ErrorBody {
  error: { code: string; details?: { fields?: Record<string, string> } }
}
interface PlanBody {
  data: { status: string; consequences: string[]; anonymizeAfterDays: number }
}

describe('profiles, sessions and account lifecycle', () => {
  let server: TestDatabaseServer | undefined
  let harness: Harness

  beforeAll(async () => {
    server = await startTestDatabaseServer()
    const url = await server.createDatabase('dorehami_auth_profile')
    const migration = runMigrations(url)
    expect(migration.status).toBe(0)
    harness = await createHarness({ databaseUrl: url })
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

  /** Full OTP sign-in; returns only what a browser would hold (a cookie). */
  async function signIn(phone: string): Promise<{ cookie: string; token: string; userId: string }> {
    const request = await harness.call('POST', '/api/v1/auth/otp/request', { body: { phone } })
    expect(request.status).toBe(202)
    const code = harness.lastCode(normalizePhone(phone) as string)
    expect(code).toMatch(/^\d{6}$/)
    const verify = await harness.call<{ data: { user: { id: string } } }>('POST', '/api/v1/auth/otp/verify', {
      body: { phone, code },
    })
    expect(verify.status).toBe(200)
    const token = verify.cookies['dorehami_session']
    expect(token).toBeTruthy()
    return {
      cookie: cookieHeader({ dorehami_session: token }),
      token: token as string,
      userId: verify.body.data.user.id,
    }
  }

  /**
   * A second browser for the same account. The cooldown is cleared first: this is
   * a test convenience for "two devices signed in", not something a user can do.
   */
  async function signInOnSecondDevice(phone: string): Promise<{ cookie: string; token: string; userId: string }> {
    await harness.db.execute(sql`truncate table otp_challenges, rate_limits`)
    return signIn(phone)
  }

  async function self(cookie: string): Promise<SelfUser> {
    const response = await harness.call<SelfBody>('GET', '/api/v1/me', { cookie })
    expect(response.status).toBe(200)
    return response.body.data
  }

  /* ------------------------------------------------------------------ self */

  it('rejects every /me route without a session, and a forged cookie', async () => {
    const forged = `dorehami_session=${'a'.repeat(64)}`
    for (const [method, path] of [
      ['GET', '/api/v1/me'],
      ['PATCH', '/api/v1/me/profile'],
      ['PATCH', '/api/v1/me/privacy'],
      ['PUT', '/api/v1/me/interests'],
      ['POST', '/api/v1/me/onboarding'],
      ['POST', '/api/v1/me/password'],
      ['PATCH', '/api/v1/me/password'],
      ['GET', '/api/v1/me/sessions'],
      ['DELETE', '/api/v1/me/account'],
      ['POST', '/api/v1/me/account/otp'],
    ] as const) {
      // GET cannot carry a body; every other method must at least parse one.
      const anonymous = await harness.call(method, path, method === 'GET' ? {} : { body: {} })
      expect(anonymous.status).toBe(401)
      const invalid = await harness.call(method, path, { cookie: forged, body: {} })
      expect(invalid.status).toBe(401)
    }
  })

  it('returns a fresh account without inventing a display name', async () => {
    const { cookie } = await signIn(PHONE_A)
    const user = await self(cookie)
    expect(user.displayName).toBe('')
    expect(user.onboarded).toBe(false)
    expect(user.hasPassword).toBe(false)
    expect(user.phone).toBe('+989121110001')
    expect(user.interests).toEqual([])
    expect(user.profileVisibility).toBe('participants-only')
    expect(user.isPlatformAdmin).toBe(false)
  })

  /* --------------------------------------------------------------- profile */

  it('updates the owner profile and clears fields with null/empty input', async () => {
    const { cookie } = await signIn(PHONE_A)
    const updated = await harness.call<SelfBody>('PATCH', '/api/v1/me/profile', {
      cookie,
      body: { displayName: 'سارا احمدی', bio: '  کتاب و کوه  ', city: 'tehran', locale: 'en' },
    })
    expect(updated.status).toBe(200)
    expect(updated.body.data.displayName).toBe('سارا احمدی')
    expect(updated.body.data.bio).toBe('کتاب و کوه')
    expect(updated.body.data.city).toMatchObject({ slug: 'tehran', nameEn: 'Tehran' })
    expect(updated.body.data.locale).toBe('en')

    // Persisted, not just echoed.
    expect((await self(cookie)).displayName).toBe('سارا احمدی')

    const cleared = await harness.call<SelfBody>('PATCH', '/api/v1/me/profile', {
      cookie,
      body: { bio: '', city: null },
    })
    expect(cleared.status).toBe(200)
    expect(cleared.body.data.bio).toBeNull()
    expect(cleared.body.data.city).toBeNull()
  })

  it('rejects unknown fields, markup and unknown catalog slugs', async () => {
    const { cookie } = await signIn(PHONE_A)
    const cases: Record<string, unknown>[] = [
      { userId: '00000000-0000-4000-8000-000000000000', displayName: 'x' },
      { isPlatformAdmin: true },
      { status: 'active' },
      { displayName: '   ' },
      { displayName: '<script>alert(1)</script>' },
      { displayName: 'a'.repeat(61) },
      { city: 'atlantis' },
      { locale: 'de' },
    ]
    for (const body of cases) {
      const response = await harness.call<ErrorBody>('PATCH', '/api/v1/me/profile', { cookie, body })
      expect(response.status).toBe(400)
      expect(response.body.error.code).toBe('VALIDATION_FAILED')
      // The message is a field key the UI translates; the input is not echoed back.
      const fields = response.body.error.details?.fields ?? {}
      expect(Object.keys(fields).length).toBeGreaterThan(0)
      expect(JSON.stringify(response.body)).not.toContain('<script>')
    }
    // Nothing above changed the stored profile.
    expect((await self(cookie)).displayName).toBe('')
  })

  it('refuses a display name another account already uses, ignoring case and padding', async () => {
    const a = await signIn(PHONE_A)
    const b = await signIn(PHONE_B)
    const first = await harness.call('PATCH', '/api/v1/me/profile', {
      cookie: a.cookie,
      body: { displayName: 'Sara' },
    })
    expect(first.status).toBe(200)

    const taken = await harness.call<ErrorBody>('PATCH', '/api/v1/me/profile', {
      cookie: b.cookie,
      body: { displayName: '  sara  ' },
    })
    expect(taken.status).toBe(400)
    expect(taken.body.error.details?.fields?.displayName).toBe('display_name_taken')
    expect((await self(b.cookie)).displayName).toBe('')

    // Keeping one's own name (including a case change) is not a collision.
    const own = await harness.call<SelfBody>('PATCH', '/api/v1/me/profile', {
      cookie: a.cookie,
      body: { displayName: 'SARA' },
    })
    expect(own.status).toBe(200)
    expect(own.body.data.displayName).toBe('SARA')
  })

  /* ------------------------------------------------------------- interests */

  it('replaces the interest set atomically and refuses unknown slugs', async () => {
    const { cookie } = await signIn(PHONE_A)
    const set = await harness.call<SelfBody>('PUT', '/api/v1/me/interests', {
      cookie,
      body: { interests: ['outdoors', 'music'] },
    })
    expect(set.status).toBe(200)
    // Presentation order comes from the catalog, not from the request.
    expect(set.body.data.interests).toEqual(['music', 'outdoors'])

    const unknown = await harness.call<ErrorBody>('PUT', '/api/v1/me/interests', {
      cookie,
      body: { interests: ['music', 'astrology'] },
    })
    expect(unknown.status).toBe(400)
    expect(unknown.body.error.details?.fields?.interests).toBe('unknown_category')
    // The whole request was rejected: no partial replacement happened.
    expect((await self(cookie)).interests).toEqual(['music', 'outdoors'])

    const tooMany = await harness.call('PUT', '/api/v1/me/interests', {
      cookie,
      body: { interests: Array.from({ length: 11 }, (_, index) => `slug-${index}`) },
    })
    expect(tooMany.status).toBe(400)

    const clear = await harness.call<SelfBody>('PUT', '/api/v1/me/interests', { cookie, body: { interests: [] } })
    expect(clear.status).toBe(200)
    expect(clear.body.data.interests).toEqual([])
  })

  /* --------------------------------------------------------------- privacy */

  it('applies profile visibility to other users and hides the private shape', async () => {
    const a = await signIn(PHONE_A)
    const b = await signIn(PHONE_B)
    await harness.call('PATCH', '/api/v1/me/profile', {
      cookie: a.cookie,
      body: { displayName: 'A', bio: 'hello', city: 'tehran' },
    })
    await harness.call('PUT', '/api/v1/me/interests', { cookie: a.cookie, body: { interests: ['music'] } })

    // Default is participants-only: another signed-in user gets a 404, not an
    // empty profile, so the endpoint does not confirm the account.
    const defaulted = await harness.call('GET', `/api/v1/profiles/${a.userId}`, { cookie: b.cookie })
    expect(defaulted.status).toBe(404)

    // The owner always sees their own profile (isSelf), regardless of visibility.
    const ownHidden = await harness.call<{ data: Record<string, unknown> }>('GET', `/api/v1/profiles/${a.userId}`, {
      cookie: a.cookie,
    })
    expect(ownHidden.status).toBe(200)
    expect(ownHidden.body.data.isSelf).toBe(true)
    // The public shape never carries the private fields, even for the owner.
    expect(Object.keys(ownHidden.body.data).sort()).toEqual(['bio', 'city', 'displayName', 'id', 'interests', 'isSelf'])
    expect(JSON.stringify(ownHidden.body)).not.toContain('+989121110001')

    const madePublic = await harness.call('PATCH', '/api/v1/me/privacy', {
      cookie: a.cookie,
      body: { profileVisibility: 'public' },
    })
    expect(madePublic.status).toBe(200)
    const published = await harness.call<{ data: Record<string, unknown> }>('GET', `/api/v1/profiles/${a.userId}`, {
      cookie: b.cookie,
    })
    expect(published.status).toBe(200)
    expect(published.body.data).toMatchObject({ displayName: 'A', bio: 'hello', isSelf: false })
    expect(published.body.data.city).toMatchObject({ slug: 'tehran' })
    expect(published.body.data.interests).toEqual(['music'])

    await harness.call('PATCH', '/api/v1/me/privacy', { cookie: a.cookie, body: { profileVisibility: 'hidden' } })
    expect((await harness.call('GET', `/api/v1/profiles/${a.userId}`, { cookie: b.cookie })).status).toBe(404)

    // Anonymous callers cannot read profiles at all in this phase.
    expect((await harness.call('GET', `/api/v1/profiles/${a.userId}`)).status).toBe(401)
    // Unknown and malformed ids answer the same 404.
    const unknown = await harness.call('GET', '/api/v1/profiles/00000000-0000-4000-8000-000000000000', {
      cookie: b.cookie,
    })
    expect(unknown.status).toBe(404)
    expect((await harness.call('GET', '/api/v1/profiles/not-a-uuid', { cookie: b.cookie })).status).toBe(404)
  })

  it('rejects invalid privacy values and does not expose a suspended profile', async () => {
    const a = await signIn(PHONE_A)
    const b = await signIn(PHONE_B)
    await harness.call('PATCH', '/api/v1/me/profile', { cookie: a.cookie, body: { displayName: 'A' } })
    await harness.call('PATCH', '/api/v1/me/privacy', { cookie: a.cookie, body: { profileVisibility: 'public' } })

    const invalid = await harness.call<ErrorBody>('PATCH', '/api/v1/me/privacy', {
      cookie: a.cookie,
      body: { attendeeListVisibility: 'everyone' },
    })
    expect(invalid.status).toBe(400)
    expect(invalid.body.error.details?.fields?.attendeeListVisibility).toBeDefined()

    expect((await harness.call('GET', `/api/v1/profiles/${a.userId}`, { cookie: b.cookie })).status).toBe(200)
    await harness.db.update(users).set({ status: 'suspended' }).where(eq(users.id, a.userId))
    expect((await harness.call('GET', `/api/v1/profiles/${a.userId}`, { cookie: b.cookie })).status).toBe(404)
  })

  /* -------------------------------------------------------------- password */

  it('sets a password, keeps the current session and revokes the others', async () => {
    const first = await signIn(PHONE_A)
    const second = await signInOnSecondDevice(PHONE_A)
    expect((await self(second.cookie)).id).toBe(first.userId)

    const short = await harness.call('POST', '/api/v1/me/password', {
      cookie: first.cookie,
      body: { password: 'short' },
    })
    expect(short.status).toBe(400)

    const set = await harness.call<SelfBody>('POST', '/api/v1/me/password', {
      cookie: first.cookie,
      body: { password: 'correct horse battery' },
    })
    expect(set.status).toBe(200)
    expect(set.body.data.hasPassword).toBe(true)

    // The device that set it stays signed in; the other one is signed out.
    expect((await harness.call('GET', '/api/v1/me', { cookie: first.cookie })).status).toBe(200)
    expect((await harness.call('GET', '/api/v1/me', { cookie: second.cookie })).status).toBe(401)
    const live = await harness.db.execute(sql`select count(*)::int as count from sessions where revoked_at is null`)
    expect(live.rows[0]?.count).toBe(1)
    // No plaintext password is stored anywhere.
    const stored = await harness.db.select({ hash: users.passwordHash }).from(users).where(eq(users.id, first.userId))
    expect(stored[0]?.hash).not.toContain('correct horse battery')
  })

  it('signs in with a password and gives identical answers for every failure', async () => {
    const { cookie, userId } = await signIn(PHONE_A)
    await harness.call('POST', '/api/v1/me/password', { cookie, body: { password: 'correct horse battery' } })

    const login = await harness.call<{ data: { user: { id: string }; isNewAccount: boolean } }>(
      'POST',
      '/api/v1/auth/password',
      { body: { phone: PHONE_A, password: 'correct horse battery' } },
    )
    expect(login.status).toBe(200)
    expect(login.body.data.user.id).toBe(userId)
    expect(login.body.data.isNewAccount).toBe(false)
    expect(login.cookies['dorehami_session']).toBeTruthy()

    const wrong = await harness.call<ErrorBody>('POST', '/api/v1/auth/password', {
      body: { phone: PHONE_A, password: 'not the password' },
    })
    const unknown = await harness.call<ErrorBody>('POST', '/api/v1/auth/password', {
      body: { phone: '09129999999', password: 'not the password' },
    })
    // Same status and code: the endpoint cannot be used to enumerate accounts…
    expect(wrong.status).toBe(401)
    expect(unknown.status).toBe(401)
    expect(wrong.body.error.code).toBe('PASSWORD_INVALID')
    expect(unknown.body.error.code).toBe('PASSWORD_INVALID')
    expect(unknown.cookies['dorehami_session']).toBeUndefined()
    // …and an unknown phone is not registered as a side effect.
    const count = await harness.db.execute(sql`select count(*)::int as count from users`)
    expect(count.rows[0]?.count).toBe(1)
  })

  it('changes the password only with the current one and revokes old credentials', async () => {
    const noPassword = await signIn(PHONE_B)
    const notSet = await harness.call<ErrorBody>('PATCH', '/api/v1/me/password', {
      cookie: noPassword.cookie,
      body: { currentPassword: 'whatever', newPassword: 'a brand new password' },
    })
    expect(notSet.status).toBe(400)
    expect(notSet.body.error.code).toBe('PASSWORD_NOT_SET')

    const { cookie } = await signIn(PHONE_A)
    await harness.call('POST', '/api/v1/me/password', { cookie, body: { password: 'first password ok' } })

    const wrongCurrent = await harness.call<ErrorBody>('PATCH', '/api/v1/me/password', {
      cookie,
      body: { currentPassword: 'not it', newPassword: 'second password ok' },
    })
    expect(wrongCurrent.status).toBe(401)
    expect(wrongCurrent.body.error.code).toBe('PASSWORD_INVALID')

    const changed = await harness.call('PATCH', '/api/v1/me/password', {
      cookie,
      body: { currentPassword: 'first password ok', newPassword: 'second password ok' },
    })
    expect(changed.status).toBe(200)

    const old = await harness.call('POST', '/api/v1/auth/password', {
      body: { phone: PHONE_A, password: 'first password ok' },
    })
    expect(old.status).toBe(401)
    const fresh = await harness.call('POST', '/api/v1/auth/password', {
      body: { phone: PHONE_A, password: 'second password ok' },
    })
    expect(fresh.status).toBe(200)

    await harness.call('PATCH', '/api/v1/me/privacy', { cookie, body: { profileVisibility: 'public' } })
    expect((await harness.call('GET', '/api/v1/me', { cookie })).status).toBe(200)
  })

  /* -------------------------------------------------------------- sessions */

  it('lists only the caller’s live sessions without leaking tokens or addresses', async () => {
    const first = await signIn(PHONE_A)
    const second = await signInOnSecondDevice(PHONE_A)
    const other = await signIn(PHONE_B)

    const list = await harness.call<{ data: { id: string; current: boolean; userAgent: string | null }[] }>(
      'GET',
      '/api/v1/me/sessions',
      { cookie: first.cookie },
    )
    expect(list.status).toBe(200)
    expect(list.body.data).toHaveLength(2)
    expect(list.body.data.filter((entry) => entry.current)).toHaveLength(1)
    const serialized = JSON.stringify(list.body)
    expect(serialized).not.toContain('token')
    expect(serialized).not.toContain('203.0.113.7')
    expect(serialized).not.toContain(other.userId)

    const otherSession = list.body.data.find((entry) => !entry.current)
    expect(otherSession).toBeTruthy()

    // B cannot revoke A's session by knowing its id.
    const foreign = await harness.call('DELETE', `/api/v1/me/sessions/${otherSession?.id}`, { cookie: other.cookie })
    expect(foreign.status).toBe(404)
    // A's session is still usable after B's attempt.
    expect((await harness.call('GET', '/api/v1/me', { cookie: second.cookie })).status).toBe(200)

    // A can revoke their own other session…
    const revoked = await harness.call<{ data: { revoked: boolean } }>(
      'DELETE',
      `/api/v1/me/sessions/${otherSession?.id}`,
      {
        cookie: first.cookie,
      },
    )
    expect(revoked.status).toBe(200)
    expect(revoked.body.data.revoked).toBe(true)
    // …and that cookie stops working immediately.
    expect((await harness.call('GET', '/api/v1/me', { cookie: second.cookie })).status).toBe(401)

    const remaining = await harness.call<{ data: unknown[] }>('GET', '/api/v1/me/sessions', { cookie: first.cookie })
    expect(remaining.body.data).toHaveLength(1)

    // Revoking twice (or a malformed id) is a 404, never a 500.
    expect(
      (await harness.call('DELETE', `/api/v1/me/sessions/${otherSession?.id}`, { cookie: first.cookie })).status,
    ).toBe(404)
    expect((await harness.call('DELETE', '/api/v1/me/sessions/nope', { cookie: first.cookie })).status).toBe(404)
  })

  it('rate-limits password guesses per phone, not only per phone+address', async () => {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const response = await harness.call<ErrorBody>('POST', '/api/v1/auth/password', {
        headers: { 'x-forwarded-for': `198.51.100.${attempt}` },
        body: { phone: PHONE_A, password: 'wrong password' },
      })
      expect(response.status).toBe(401)
    }
    // A fresh address would defeat a phone+IP key; the phone key must still hold.
    const limited = await harness.call<ErrorBody>('POST', '/api/v1/auth/password', {
      headers: { 'x-forwarded-for': '198.51.100.99' },
      body: { phone: PHONE_A, password: 'wrong password' },
    })
    expect(limited.status).toBe(429)
    expect(limited.body.error.code).toBe('RATE_LIMITED')
  })

  it('extends the idle deadline when a session is used', async () => {
    const session = await signIn(PHONE_A)
    // Simulate an hour-old deadline and a two-day-old last-seen stamp: the next
    // authenticated request must extend both, not leave them frozen at creation.
    await harness.db.execute(sql`
      update sessions
         set idle_expires_at = now() + interval '1 hour',
             last_seen_at = now() - interval '2 days'
       where user_id = ${session.userId}
    `)
    expect((await harness.call('GET', '/api/v1/me', { cookie: session.cookie })).status).toBe(200)
    const after = await harness.db.execute<{ idle_days: number; last_seen_days: number }>(sql`
      select extract(epoch from (idle_expires_at - now())) / 86400 as idle_days,
             extract(epoch from (now() - last_seen_at)) / 86400 as last_seen_days
        from sessions
       where user_id = ${session.userId}
    `)
    expect(Number(after.rows[0]?.idle_days)).toBeGreaterThan(20)
    expect(Number(after.rows[0]?.last_seen_days)).toBeLessThan(0.01)
  })

  it('revokes every session, including the caller’s own, on logout-all', async () => {
    const first = await signIn(PHONE_A)
    const second = await signInOnSecondDevice(PHONE_A)
    const all = await harness.call<{ data: { signedOut: boolean } }>('POST', '/api/v1/auth/logout-all', {
      cookie: first.cookie,
    })
    expect(all.status).toBe(200)
    expect(all.body.data.signedOut).toBe(true)
    expect((await harness.call('GET', '/api/v1/me', { cookie: first.cookie })).status).toBe(401)
    expect((await harness.call('GET', '/api/v1/me', { cookie: second.cookie })).status).toBe(401)
    const live = await harness.db.execute(sql`select count(*)::int as count from sessions where revoked_at is null`)
    expect(live.rows[0]?.count).toBe(0)
  })

  /* -------------------------------------------------------------- deletion */

  it('deletes an account only with the current password, then locks it out', async () => {
    const { cookie, userId } = await signIn(PHONE_A)
    await harness.call('POST', '/api/v1/me/password', { cookie, body: { password: 'correct horse battery' } })

    const unconfirmed = await harness.call<ErrorBody>('DELETE', '/api/v1/me/account', {
      cookie,
      body: { confirmation: 'yes', password: 'correct horse battery' },
    })
    expect(unconfirmed.status).toBe(400)

    const wrongPassword = await harness.call<ErrorBody>('DELETE', '/api/v1/me/account', {
      cookie,
      body: { confirmation: 'delete', password: 'wrong password' },
    })
    expect(wrongPassword.status).toBe(401)
    expect(wrongPassword.body.error.code).toBe('PASSWORD_INVALID')
    expect((await harness.call('GET', '/api/v1/me', { cookie })).status).toBe(200)

    const deleted = await harness.call<PlanBody>('DELETE', '/api/v1/me/account', {
      cookie,
      body: { confirmation: 'delete', password: 'correct horse battery' },
    })
    expect(deleted.status).toBe(200)
    expect(deleted.body.data.status).toBe('deletion_pending')
    expect(deleted.body.data.consequences).toContain('account.sessionsRevoked')
    expect(deleted.body.data.anonymizeAfterDays).toBe(30)

    // The session is dead in the database, not just cleared in the response.
    expect((await harness.call('GET', '/api/v1/me', { cookie })).status).toBe(401)
    const live = await harness.db.execute(sql`select count(*)::int as count from sessions where revoked_at is null`)
    expect(live.rows[0]?.count).toBe(0)

    // A pending deletion blocks login by both paths and hides the profile, while
    // the row (and the audit trail) stay in place until anonymization runs.
    // (The earlier challenge would otherwise answer the resend cooldown first.)
    await harness.db.execute(sql`truncate table otp_challenges, rate_limits`)
    const otp = await harness.call('POST', '/api/v1/auth/otp/request', { body: { phone: PHONE_A } })
    expect(otp.status).toBe(202)
    const code = harness.lastCode(normalizePhone(PHONE_A) as string)
    expect(code).toMatch(/^\d{6}$/)
    const verify = await harness.call<ErrorBody>('POST', '/api/v1/auth/otp/verify', {
      body: { phone: PHONE_A, code },
    })
    expect(verify.status).toBe(403)
    expect(verify.body.error.code).toBe('ACCOUNT_DELETION_PENDING')
    const password = await harness.call('POST', '/api/v1/auth/password', {
      body: { phone: PHONE_A, password: 'correct horse battery' },
    })
    expect(password.status).toBe(401)

    const row = await harness.db
      .select({ status: users.status, phone: users.phone })
      .from(users)
      .where(eq(users.id, userId))
    expect(row[0]).toMatchObject({ status: 'deletion_pending', phone: '+989121110001' })

    const audit = await harness.db.select().from(auditLogs).where(eq(auditLogs.action, 'user.deletion_requested'))
    expect(audit).toHaveLength(1)
    expect(audit[0]?.targetId).toBe(userId)
  })

  it('makes a password-less deletion require a fresh OTP marker bound to that account', async () => {
    const a = await signIn(PHONE_A)
    const b = await signIn(PHONE_B)

    // A session cookie alone is not enough for an irreversible action.
    const noProof = await harness.call<ErrorBody>('DELETE', '/api/v1/me/account', {
      cookie: a.cookie,
      body: { confirmation: 'delete' },
    })
    expect(noProof.status).toBe(401)
    expect(noProof.body.error.code).toBe('UNAUTHENTICATED')

    // Step one: a challenge for the signed-in number only.
    const requested = await harness.call<{ data: { phone: string; expiresAt: string } }>(
      'POST',
      '/api/v1/me/account/otp',
      { cookie: a.cookie },
    )
    expect(requested.status).toBe(200)
    expect(requested.body.data.phone).toBe('+989121110001')
    const code = harness.lastCode('+989121110001') as string
    expect(code).toMatch(/^\d{6}$/)

    const wrongCode = await harness.call<ErrorBody>('POST', '/api/v1/me/account/verify', {
      cookie: a.cookie,
      body: { code: code === '000000' ? '111111' : '000000' },
    })
    expect(wrongCode.status).toBe(401)
    expect(wrongCode.body.error.code).toBe('OTP_INVALID')

    const verified = await harness.call<{ data: { reauthenticated: boolean } }>('POST', '/api/v1/me/account/verify', {
      cookie: a.cookie,
      body: { code },
    })
    expect(verified.status).toBe(200)
    expect(verified.body.data.reauthenticated).toBe(true)
    // Verification proves the phone; it must not mint a new session.
    expect(verified.cookies['dorehami_session']).toBeUndefined()
    const marker = verified.cookies['dorehami_delete_reauth']
    expect(marker).toBeTruthy()
    const markerCookie = verified.rawCookies.find((line) => line.startsWith('dorehami_delete_reauth='))
    expect(markerCookie).toMatch(/HttpOnly/i)
    expect(markerCookie).toMatch(/SameSite=Strict/i)
    // The consumed code cannot be replayed for a second marker.
    const replay = await harness.call('POST', '/api/v1/me/account/verify', { cookie: a.cookie, body: { code } })
    expect(replay.status).toBe(401)

    // A tampered marker is rejected…
    const tampered = `${(marker as string).slice(0, -1)}${(marker as string).endsWith('a') ? 'b' : 'a'}`
    const tamperedDelete = await harness.call('DELETE', '/api/v1/me/account', {
      cookie: cookieHeader({ dorehami_session: a.token, dorehami_delete_reauth: tampered }),
      body: { confirmation: 'delete' },
    })
    expect(tamperedDelete.status).toBe(401)

    // …so is one signed for a different account (A's marker in B's browser)…
    const crossAccount = await harness.call('DELETE', '/api/v1/me/account', {
      cookie: cookieHeader({ dorehami_session: b.token, dorehami_delete_reauth: marker }),
      body: { confirmation: 'delete' },
    })
    expect(crossAccount.status).toBe(401)

    // …and so is an expired one, even with a valid signature.
    const expiredPayload = Buffer.from(`${a.userId}:${Date.now() - 60_000}`).toString('base64url')
    const expiredSignature = createHmac('sha256', sessionSecret(getAppConfig()))
      .update(`delete:${expiredPayload}`)
      .digest('hex')
    const expiredDelete = await harness.call('DELETE', '/api/v1/me/account', {
      cookie: cookieHeader({
        dorehami_session: a.token,
        dorehami_delete_reauth: `${expiredPayload}.${expiredSignature}`,
      }),
      body: { confirmation: 'delete' },
    })
    expect(expiredDelete.status).toBe(401)
    // None of the refused attempts touched either account.
    expect((await harness.call('GET', '/api/v1/me', { cookie: a.cookie })).status).toBe(200)
    expect((await harness.call('GET', '/api/v1/me', { cookie: b.cookie })).status).toBe(200)

    const deleted = await harness.call<PlanBody>('DELETE', '/api/v1/me/account', {
      cookie: cookieHeader({ dorehami_session: a.token, dorehami_delete_reauth: marker }),
      body: { confirmation: 'delete' },
    })
    expect(deleted.status).toBe(200)
    expect(deleted.body.data.status).toBe('deletion_pending')
    expect((await harness.call('GET', '/api/v1/me', { cookie: b.cookie })).status).toBe(200)
  })

  it('keeps the deletion audit entry when the account is later anonymized', async () => {
    const { cookie, userId } = await signIn(PHONE_A)
    await harness.call('POST', '/api/v1/me/password', { cookie, body: { password: 'correct horse battery' } })
    await harness.call('DELETE', '/api/v1/me/account', {
      cookie,
      body: { confirmation: 'delete', password: 'correct horse battery' },
    })

    const { anonymizeAccount } = await import('../../server/services/auth/profile')
    await anonymizeAccount(harness.db, userId)
    const row = await harness.db
      .select({ status: users.status, phone: users.phone, hash: users.passwordHash })
      .from(users)
    expect(row[0]).toMatchObject({ status: 'deleted', phone: null, hash: null })
    const audit = await harness.db.select().from(auditLogs).where(eq(auditLogs.action, 'user.deletion_requested'))
    expect(audit[0]?.targetId).toBe(userId)
  })
})
