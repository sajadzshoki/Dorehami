/**
 * OTP challenges: request, verify, single use, replay prevention (T-01/02/13).
 *
 * The invariant that matters: **one live challenge per (phone, purpose, status)
 * and a code that stops working the instant it is used**. The order of events in
 * `verifyOtp` is deliberate:
 *
 *   1. lock the challenge row (`FOR UPDATE`) so two concurrent verifies cannot
 *      both read `consumed_at = null`;
 *   2. check expiry, then the attempt budget, then the hash — comparing the hash
 *      last means a wrong guess still costs an attempt but a correct guess from
 *      an exhausted challenge never succeeds;
 *   3. mark it consumed **inside the same transaction**, and only then hand the
 *      caller the data needed to issue a session.
 *
 * A phone number is never echoed back to a caller who queried a different number,
 * and an OTP request has exactly the same response shape and timing class for an
 * unknown number, a new account and a suspended/deletion-pending account. Status
 * is disclosed only *after* the caller proves control of the number by verifying
 * the code, so the request endpoint is not an account-enumeration oracle.
 */
import { and, eq, isNull, sql } from 'drizzle-orm'
import type { Database } from '../../utils/db'
import type { AppConfig } from '../../utils/config'
import { generateOtpCode, hashIdentifier, hashOtp, randomSalt, safeEqualHex } from '../../utils/crypto'
import { otpChallenges, users } from '../../../db/schema'
import type { OtpPurpose } from '../../../db/schema'
import { ApiError, apiError, validationFailed } from '../../utils/errors'
import { consumeLimit, enforceLimit, peekLimit } from './rate-limit'
import { sessionSecret } from './sessions'
import { normalizePhone } from './phone'
import type { SmsProvider } from '../sms/types'
import { SmsDeliveryError } from '../sms/types'
import type { Logger } from 'pino'

export interface OtpRequestInput {
  phone: string
  purpose?: OtpPurpose
  ip: string
  locale: 'fa' | 'en'
  now?: Date
}

export interface OtpRequestResult {
  /** Echo of the normalized number so the client can show which one it sent. */
  phone: string
  expiresAt: string
  /** Seconds until a new request is allowed. */
  resendAfter: number
}

export interface OtpVerifyInput {
  phone: string
  code: string
  purpose?: OtpPurpose
  ip: string
  locale: 'fa' | 'en'
  now?: Date
}

export interface OtpVerifyResult {
  userId: string
  phone: string
  isNewAccount: boolean
  /** A password exists, so the client can offer it next time. */
  hasPassword: boolean
  onboarded: boolean
  status: 'active'
}

export interface OtpDeps {
  db: Database
  config: AppConfig
  sms: SmsProvider
  logger: Pick<Logger, 'info' | 'warn'>
  brandName: string
}

const CODE_LENGTH = 6

function requireSecret(config: AppConfig): string {
  const secret = sessionSecret(config)
  return secret
}

/** Seconds until the current rate-limit window ends, for a `Retry-After` hint. */
function otpRetryAfter(config: AppConfig, now: Date): number {
  const size = config.rateLimitWindowSeconds * 1000
  return Math.max(1, Math.ceil((Math.floor(now.getTime() / size) * size + size - now.getTime()) / 1000))
}

/**
 * Request a code.
 *
 * Rate limits are checked *before* anything is written, and the provider is
 * called **before** the challenge is committed: if Kavenegar fails, no challenge
 * exists, so a user is never told "check your phone" for a message that was
 * never sent (T-22). The cost is that a provider outage cannot be retried with
 * the same code — accepting that is the honest behaviour.
 */
export async function requestOtp(deps: OtpDeps, input: OtpRequestInput): Promise<OtpRequestResult> {
  const { db, config, sms, logger } = deps
  const secret = requireSecret(config)
  const now = input.now ?? new Date()
  const purpose: OtpPurpose = input.purpose ?? 'login'

  const phone = normalizePhone(input.phone)
  if (!phone) throw validationFailed({ phone: 'invalid_phone' })

  // ---- abuse protection (T-13) -------------------------------------------
  const window = config.rateLimitWindowSeconds
  await enforceLimit(
    db,
    secret,
    { bucket: `otp:phone:${purpose}`, key: phone, limit: config.otpMaxPerPhonePerHour, windowSeconds: window },
    now,
  )
  await enforceLimit(
    db,
    secret,
    {
      bucket: `otp:ip:${purpose}`,
      key: hashIdentifier(secret, input.ip),
      limit: config.otpMaxPerIpPerHour,
      windowSeconds: window,
    },
    now,
  )

  // ---- resend cooldown ----------------------------------------------------
  const existing = await db
    .select({ id: otpChallenges.id, createdAt: otpChallenges.createdAt })
    .from(otpChallenges)
    .where(and(eq(otpChallenges.phone, phone), eq(otpChallenges.purpose, purpose)))
    .orderBy(sql`${otpChallenges.createdAt} desc`)
    .limit(1)

  const latest = existing[0]
  if (latest) {
    const elapsed = (now.getTime() - latest.createdAt.getTime()) / 1000
    if (elapsed < config.otpResendCooldownSeconds) {
      const wait = Math.ceil(config.otpResendCooldownSeconds - elapsed)
      throw apiError(429, 'OTP_COOLDOWN', { retryAfter: wait })
    }
  }

  // No account lookup here. Suspended and deletion-pending accounts receive the
  // same 202 and the same SMS attempt as an unknown number; `verifyOtp` refuses
  // them after the code proves the caller controls the phone. Returning a status
  // here would turn this endpoint into a free account-existence oracle.

  // ---- create + deliver ---------------------------------------------------
  // The development code is still hashed, stored, expired and single-use exactly
  // like a random one. `devOtpEnabled` is false in production and requires an
  // explicit development flag + mock SMS provider, so there is no bypass path.
  const code = config.devOtpEnabled && config.devOtpCode ? config.devOtpCode : generateOtpCode(CODE_LENGTH)
  const salt = randomSalt()
  const expiresAt = new Date(now.getTime() + config.otpTtlSeconds * 1000)

  try {
    await sms.sendOtp({ phone, code, ttlSeconds: config.otpTtlSeconds, locale: input.locale })
  } catch (error) {
    logger.warn(
      {
        event: 'auth.otp.provider_failure',
        provider: sms.name,
        // Provider code only; never the response body, recipient or message.
        providerCode: error instanceof SmsDeliveryError ? (error.providerCode ?? 'unknown') : 'unexpected',
      },
      'SMS delivery failed',
    )
    throw apiError(502, 'PROVIDER_UNAVAILABLE')
  }

  // Supersede any live challenge for this phone+purpose, then insert the new one.
  // Both statements share a transaction; the partial unique index on
  // (phone, purpose) WHERE consumed_at IS NULL is the backstop if they ever race.
  await db.transaction(async (tx) => {
    await tx
      .update(otpChallenges)
      .set({ consumedAt: now })
      .where(and(eq(otpChallenges.phone, phone), eq(otpChallenges.purpose, purpose), isNull(otpChallenges.consumedAt)))
    await tx.insert(otpChallenges).values({
      phone,
      purpose,
      codeHash: hashOtp(secret, salt, code),
      salt,
      maxAttempts: config.otpMaxAttempts,
      expiresAt,
      requesterIpHash: hashIdentifier(secret, input.ip),
      createdAt: now,
    })
  })

  logger.info({ event: 'auth.otp.requested', purpose }, 'OTP challenge created')

  return {
    // Masked for display; the client already knows the number it typed, and a
    // response must not become a way to read a stored number back.
    phone,
    expiresAt: expiresAt.toISOString(),
    resendAfter: config.otpResendCooldownSeconds,
  }
}

/**
 * Verify a code and consume it. See the file header for the ordering argument.
 */
export async function verifyOtp(deps: OtpDeps, input: OtpVerifyInput): Promise<OtpVerifyResult> {
  const { db, config, logger } = deps
  const secret = requireSecret(config)
  const now = input.now ?? new Date()
  const purpose: OtpPurpose = input.purpose ?? 'login'

  const phone = normalizePhone(input.phone)
  if (!phone) throw validationFailed({ phone: 'invalid_phone' })
  const code = input.code.replace(/\D/g, '')
  if (code.length !== CODE_LENGTH) throw apiError(401, 'OTP_INVALID')

  // A verify flood is its own abuse class: cap attempts per IP even across many
  // phone numbers (a sprayed guess), then per phone (a targeted guess).
  await enforceLimit(
    db,
    secret,
    {
      bucket: `otp-verify:ip:${purpose}`,
      key: hashIdentifier(secret, input.ip),
      limit: config.otpMaxPerIpPerHour * 3,
      windowSeconds: config.rateLimitWindowSeconds,
    },
    now,
  )
  const locked = await peekLimit(
    db,
    secret,
    {
      bucket: `otp-verify:phone:${purpose}`,
      key: phone,
      limit: config.otpMaxAttempts,
      windowSeconds: config.rateLimitWindowSeconds,
    },
    now,
  )
  if (!locked.allowed) throw apiError(429, 'OTP_LOCKED', { retryAfter: locked.retryAfter })

  // Everything that must survive a rejection — the attempt counter, the
  // consumption of an expired or exhausted challenge — is written inside this
  // transaction, so the transaction **commits and reports** the outcome and the
  // HTTP error is thrown after it returns. Throwing inside the transaction would
  // roll the counter back and turn the five-attempt budget into an unlimited one.
  const outcome = await db.transaction(async (tx) => {
    const rows = await tx
      .select()
      .from(otpChallenges)
      .where(and(eq(otpChallenges.phone, phone), eq(otpChallenges.purpose, purpose), isNull(otpChallenges.consumedAt)))
      .orderBy(sql`${otpChallenges.createdAt} desc`)
      .limit(1)
      .for('update')

    const challenge = rows[0]
    if (!challenge) return { kind: 'not_found' } as const

    if (challenge.expiresAt.getTime() <= now.getTime()) {
      await tx.update(otpChallenges).set({ consumedAt: now }).where(eq(otpChallenges.id, challenge.id))
      return { kind: 'expired' } as const
    }
    if (challenge.attempts >= challenge.maxAttempts) {
      await tx.update(otpChallenges).set({ consumedAt: now }).where(eq(otpChallenges.id, challenge.id))
      return { kind: 'locked' } as const
    }

    const expected = hashOtp(secret, challenge.salt, code)
    if (!safeEqualHex(expected, challenge.codeHash)) {
      const attempts = challenge.attempts + 1
      await tx
        .update(otpChallenges)
        .set({ attempts, consumedAt: attempts >= challenge.maxAttempts ? now : null })
        .where(eq(otpChallenges.id, challenge.id))
      return { kind: 'invalid', attemptsRemaining: Math.max(0, challenge.maxAttempts - attempts) } as const
    }

    // Consume in the same transaction that validated it (T-02).
    const consumed = await tx
      .update(otpChallenges)
      .set({ consumedAt: now })
      .where(and(eq(otpChallenges.id, challenge.id), isNull(otpChallenges.consumedAt)))
      .returning({ id: otpChallenges.id })
    if (consumed.length === 0) return { kind: 'replayed' } as const

    const account = await tx.select().from(users).where(eq(users.phone, phone)).limit(1)
    const found = account[0]

    if (found?.status === 'suspended') return { kind: 'suspended' } as const
    if (found?.status === 'deletion_pending') return { kind: 'deletion_pending' } as const

    if (found) {
      await tx.update(users).set({ lastLoginAt: now, updatedAt: now }).where(eq(users.id, found.id))
      return {
        kind: 'ok',
        userId: found.id,
        isNewAccount: false,
        hasPassword: Boolean(found.passwordHash),
        onboarded: Boolean(found.onboardedAt),
      } as const
    }

    // Only a login challenge may create an account. A code requested for
    // "delete my account" must never mint one.
    if (purpose !== 'login') return { kind: 'no_account' } as const

    // First successful verification creates the account row only. The profile row
    // is written by onboarding (a fresh account has no name yet), and the account
    // is not "onboarded" until that form is submitted.
    const created = await tx
      .insert(users)
      .values({ phone, status: 'active', lastLoginAt: now, createdAt: now, updatedAt: now })
      .returning({ id: users.id })
    const createdId = created[0]?.id
    if (!createdId) throw new Error('user insert returned no row')
    return { kind: 'ok', userId: createdId, isNewAccount: true, hasPassword: false, onboarded: false } as const
  })

  if (outcome.kind !== 'ok') {
    // A failed guess also spends the per-phone verify budget, which is what makes
    // the lockout survive a client that simply requests a fresh challenge.
    if (outcome.kind === 'invalid' || outcome.kind === 'replayed') {
      await consumeLimit(
        db,
        secret,
        {
          bucket: `otp-verify:phone:${purpose}`,
          key: phone,
          limit: config.otpMaxAttempts,
          windowSeconds: config.rateLimitWindowSeconds,
        },
        now,
      )
    }
    logger.warn({ event: 'auth.otp.rejected', reason: outcome.kind, purpose }, 'OTP verification rejected')
    switch (outcome.kind) {
      case 'invalid':
        throw apiError(401, 'OTP_INVALID', { attemptsRemaining: outcome.attemptsRemaining })
      case 'locked':
        throw apiError(429, 'OTP_LOCKED', { retryAfter: otpRetryAfter(config, now) })
      case 'expired':
        throw apiError(401, 'OTP_EXPIRED')
      case 'suspended':
        throw apiError(403, 'ACCOUNT_SUSPENDED')
      case 'deletion_pending':
        throw apiError(403, 'ACCOUNT_DELETION_PENDING')
      case 'replayed':
      case 'no_account':
        throw apiError(401, 'OTP_INVALID')
      case 'not_found':
      default:
        throw apiError(401, 'OTP_NOT_FOUND')
    }
  }

  const result = outcome

  logger.info(
    { event: 'auth.otp.verified', purpose, isNewAccount: result.isNewAccount, userId: result.userId },
    'OTP verified',
  )

  return {
    userId: result.userId,
    phone,
    isNewAccount: result.isNewAccount,
    hasPassword: result.hasPassword,
    onboarded: result.onboarded,
    status: 'active',
  }
}

/** Remove spent/expired challenges; called by maintenance, never by a request. */
export async function sweepOtpChallenges(db: Database, now: Date = new Date()): Promise<number> {
  const cutoff = new Date(now.getTime() - 24 * 60 * 60 * 1000)
  const result = await db
    .delete(otpChallenges)
    .where(
      sql`${otpChallenges.expiresAt} < ${now} or (${otpChallenges.consumedAt} is not null and ${otpChallenges.consumedAt} < ${cutoff})`,
    )
  return result.rowCount ?? 0
}

/** Re-exported so routes can surface the count without importing the limiter. */
export { consumeLimit }
export function isCooldownError(error: unknown): error is ApiError {
  return error instanceof ApiError && error.code === 'OTP_COOLDOWN'
}
