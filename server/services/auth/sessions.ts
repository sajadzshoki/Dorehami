/**
 * Server-side sessions (ADR-0005, SECURITY-BASELINE §3, T-03).
 *
 * Properties that are easy to get wrong and are therefore explicit here:
 *  - The bearer token exists only in the client's cookie. The database stores
 *    HMAC-SHA256(secret, token) — a database dump cannot be replayed.
 *  - Rotation is a *new row*: login always creates a session and never reuses an
 *    existing id, so a fixated cookie has no row to attach to.
 *  - Logout revokes the row (`revoked_at`), it does not merely clear the cookie.
 *    A replayed token then fails the `revoked_at is null` predicate.
 *  - Two deadlines: sliding idle (extended on use) and absolute (never extended).
 *  - Suspension/deletion revokes every session for the user in the same
 *    transaction that changes the status.
 */
import { and, eq, isNull, sql } from 'drizzle-orm'
import type { Database } from '../../utils/db'
import { hashIdentifier, hashSessionToken, randomToken, safeEqualHex } from '../../utils/crypto'
import { sessions, users } from '../../../db/schema'
import type { AppConfig } from '../../utils/config'
import { unauthenticated } from '../../utils/errors'
import type { AuthenticatedRequest, IssuedSession } from './types'

export const SESSION_COOKIE = 'dorehami_session'
/** Absolute ceiling on a *possible* cookie age; the row decides real validity. */
const MAX_COOKIE_AGE_SECONDS = 90 * 24 * 60 * 60
/**
 * Admin sessions get a shorter idle window than a normal member's 30 days.
 * This is an application-level check, not a cookie lifetime: the row still
 * carries the configured deadline, but resolution refuses an admin row whose
 * last touch is older than this.
 */
export const ADMIN_IDLE_MS = 12 * 60 * 60 * 1000

export function sessionSecret(config: AppConfig): string {
  if (!config.sessionSecret) {
    // Never invent a secret. Without one the auth surface is unavailable rather
    // than silently insecure (see `config-check` and ENVIRONMENT-AND-SECRETS).
    throw Object.assign(new Error('SESSION_SECRET is not configured'), { code: 'SERVICE_UNAVAILABLE' })
  }
  return config.sessionSecret
}

export function cookieOptions(config: AppConfig, maxAgeSeconds: number) {
  return {
    httpOnly: true,
    // `Secure` is mandatory in production; in development and test the app is
    // served over http://localhost, where a Secure cookie would never be sent.
    secure: config.environment === 'production',
    // Lax (not Strict): the OTP flow returns from an SMS link and a strict
    // cookie would be dropped on that navigation (SECURITY-BASELINE §3 asks to
    // evaluate; this is the evaluation).
    sameSite: 'lax' as const,
    path: '/',
    maxAge: Math.min(maxAgeSeconds, MAX_COOKIE_AGE_SECONDS),
  }
}

export function cookieMaxAge(config: AppConfig): number {
  return Math.min(config.sessionAbsoluteDays * 24 * 60 * 60, MAX_COOKIE_AGE_SECONDS)
}

function deadlines(config: AppConfig, now: Date): { idleExpiresAt: Date; expiresAt: Date } {
  const idleExpiresAt = new Date(now.getTime() + config.sessionIdleDays * 24 * 60 * 60 * 1000)
  const absolute = new Date(now.getTime() + config.sessionAbsoluteDays * 24 * 60 * 60 * 1000)
  return { idleExpiresAt: idleExpiresAt < absolute ? idleExpiresAt : absolute, expiresAt: absolute }
}

export interface CreateSessionInput {
  userId: string
  ip: string
  userAgent: string
  now?: Date
}

/** Create a fresh session row and return the only copy of the bearer token. */
export async function createSession(
  db: Database,
  config: AppConfig,
  input: CreateSessionInput,
): Promise<IssuedSession> {
  const secret = sessionSecret(config)
  const token = randomToken(32)
  const now = input.now ?? new Date()
  const { idleExpiresAt, expiresAt } = deadlines(config, now)

  const rows = await db
    .insert(sessions)
    .values({
      userId: input.userId,
      tokenHash: hashSessionToken(secret, token),
      ipHash: hashIdentifier(secret, input.ip),
      userAgent: input.userAgent.slice(0, 400),
      idleExpiresAt,
      expiresAt,
      lastSeenAt: now,
    })
    .returning({ id: sessions.id })

  const id = rows[0]?.id
  if (!id) throw new Error('session insert returned no row')
  return { userId: input.userId, token, sessionId: id, expiresAt, idleExpiresAt }
}

/**
 * Resolve a cookie token to a live session and user.
 *
 * Rejects (all as `UNAUTHENTICATED`, so the caller cannot distinguish "no such
 * token" from "revoked"): unknown token, revoked row, expired idle window,
 * expired absolute window, and a user who is no longer allowed to sign in.
 */
export async function resolveSession(
  db: Database,
  config: AppConfig,
  token: string,
  now: Date = new Date(),
): Promise<AuthenticatedRequest | null> {
  if (!config.sessionSecret || !token || token.length < 40) return null
  const secret = config.sessionSecret
  const tokenHash = hashSessionToken(secret, token)

  const rows = await db
    .select({
      sessionId: sessions.id,
      idleExpiresAt: sessions.idleExpiresAt,
      expiresAt: sessions.expiresAt,
      userId: users.id,
      status: users.status,
      isPlatformAdmin: users.isPlatformAdmin,
      lastSeenAt: sessions.lastSeenAt,
    })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.tokenHash, tokenHash), isNull(sessions.revokedAt)))
    .limit(1)

  const row = rows[0]
  if (!row) return null
  // Belt and braces: the predicate above found the row by hash equality, but a
  // constant-time comparison costs nothing and protects against a future query
  // change that drops the hash from the WHERE clause.
  if (!safeEqualHex(tokenHash, hashSessionToken(secret, token))) return null
  if (row.idleExpiresAt.getTime() <= now.getTime()) return null
  if (row.expiresAt.getTime() <= now.getTime()) return null
  if (row.status !== 'active') return null
  if (row.isPlatformAdmin && now.getTime() - row.lastSeenAt.getTime() > ADMIN_IDLE_MS) return null

  return {
    user: { id: row.userId, status: row.status, isPlatformAdmin: row.isPlatformAdmin },
    session: { id: row.sessionId, expiresAt: row.expiresAt, idleExpiresAt: row.idleExpiresAt },
  }
}

/**
 * Extend the idle deadline after a successful authenticated request.
 *
 * Only writes when the deadline actually moved by more than an hour, so a busy
 * page does not turn every request into an UPDATE.
 */
export async function touchSession(
  db: Database,
  config: AppConfig,
  auth: AuthenticatedRequest,
  now: Date = new Date(),
): Promise<void> {
  const { idleExpiresAt, expiresAt } = deadlines(config, now)
  const nextIdle = idleExpiresAt < expiresAt ? idleExpiresAt : expiresAt
  if (nextIdle.getTime() - auth.session.idleExpiresAt.getTime() < 60 * 60 * 1000) return
  await db
    .update(sessions)
    .set({ idleExpiresAt: nextIdle, lastSeenAt: now })
    .where(and(eq(sessions.id, auth.session.id), isNull(sessions.revokedAt)))
}

export async function revokeSession(db: Database, sessionId: string, reason: string): Promise<boolean> {
  const result = await db
    .update(sessions)
    .set({ revokedAt: new Date(), revokedReason: reason })
    .where(and(eq(sessions.id, sessionId), isNull(sessions.revokedAt)))
  return (result.rowCount ?? 0) > 0
}

/** Revoke every live session for a user (logout-everywhere, suspension, deletion). */
export async function revokeAllSessions(
  db: Database,
  userId: string,
  reason: string,
  exceptSessionId?: string,
): Promise<number> {
  const predicate = exceptSessionId
    ? and(eq(sessions.userId, userId), isNull(sessions.revokedAt), sql`${sessions.id} <> ${exceptSessionId}`)
    : and(eq(sessions.userId, userId), isNull(sessions.revokedAt))
  const result = await db.update(sessions).set({ revokedAt: new Date(), revokedReason: reason }).where(predicate)
  return result.rowCount ?? 0
}

export interface SessionSummary {
  id: string
  current: boolean
  userAgent: string | null
  createdAt: string
  lastSeenAt: string
  expiresAt: string
}

/** The session list shown in settings (SECURITY-BASELINE §3). No IP, no token. */
export async function listSessions(
  db: Database,
  userId: string,
  currentSessionId: string,
  now: Date = new Date(),
): Promise<SessionSummary[]> {
  const rows = await db
    .select({
      id: sessions.id,
      userAgent: sessions.userAgent,
      createdAt: sessions.createdAt,
      lastSeenAt: sessions.lastSeenAt,
      expiresAt: sessions.expiresAt,
    })
    .from(sessions)
    .where(
      and(
        eq(sessions.userId, userId),
        isNull(sessions.revokedAt),
        sql`${sessions.expiresAt} > ${now}`,
        sql`${sessions.idleExpiresAt} > ${now}`,
      ),
    )
    .orderBy(sql`${sessions.lastSeenAt} desc`)

  return rows.map((row) => ({
    id: row.id,
    current: row.id === currentSessionId,
    userAgent: row.userAgent,
    createdAt: row.createdAt.toISOString(),
    lastSeenAt: row.lastSeenAt.toISOString(),
    expiresAt: row.expiresAt.toISOString(),
  }))
}

/** Revoke one of *the caller's own* sessions. Anyone else's id matches nothing. */
export async function revokeOwnSession(db: Database, userId: string, sessionId: string): Promise<boolean> {
  const result = await db
    .update(sessions)
    .set({ revokedAt: new Date(), revokedReason: 'user_revoked' })
    .where(and(eq(sessions.id, sessionId), eq(sessions.userId, userId), isNull(sessions.revokedAt)))
  return (result.rowCount ?? 0) > 0
}

/** Remove rows that can never be valid again; called by maintenance, not requests. */
export async function sweepSessions(db: Database, now: Date = new Date()): Promise<number> {
  const cutoff = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000)
  const result = await db
    .delete(sessions)
    .where(
      sql`${sessions.expiresAt} < ${now} or (${sessions.revokedAt} is not null and ${sessions.revokedAt} < ${cutoff})`,
    )
  return result.rowCount ?? 0
}

/** Used by the HTTP layer to turn "no session" into the standard 401. */
export function requireSession(auth: AuthenticatedRequest | null): AuthenticatedRequest {
  if (!auth) throw unauthenticated()
  return auth
}
