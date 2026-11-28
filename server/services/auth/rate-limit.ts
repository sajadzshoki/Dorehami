/**
 * Fixed-window rate limiting, stored in PostgreSQL.
 *
 * Why the database and not an in-process counter: the product runs one app
 * container today, but any restart (or a second instance) would reset an
 * in-memory limiter, and an OTP flood costs real money (T-13). A row per
 * (bucket, key, window) with a composite primary key lets the increment be a
 * single `INSERT … ON CONFLICT DO UPDATE` — atomic under concurrency, so two
 * parallel requests cannot both pass the last remaining slot.
 *
 * Keys are hashed with the server secret before storage: a rate-limit table must
 * not become a log of phone numbers or IPs.
 */
import { sql } from 'drizzle-orm'
import type { Database } from '../../utils/db'
import { hashIdentifier } from '../../utils/crypto'
import { rateLimits } from '../../../db/schema'
import { rateLimited } from '../../utils/errors'

export interface LimitCheck {
  bucket: string
  /** Raw key (phone, IP, session id). Hashed before it touches the database. */
  key: string
  limit: number
  windowSeconds: number
}

export interface LimitResult {
  allowed: boolean
  remaining: number
  /** Seconds until the window resets; only set when `allowed` is false. */
  retryAfter: number
}

/** Align a timestamp to the start of its fixed window (UTC). */
export function windowStart(now: Date, windowSeconds: number): Date {
  const size = windowSeconds * 1000
  return new Date(Math.floor(now.getTime() / size) * size)
}

export async function consumeLimit(
  db: Database,
  secret: string,
  check: LimitCheck,
  now: Date = new Date(),
): Promise<LimitResult> {
  const start = windowStart(now, check.windowSeconds)
  const keyHash = hashIdentifier(secret, `${check.bucket}:${check.key}`)
  const rows = await db
    .insert(rateLimits)
    .values({ bucket: check.bucket, keyHash, windowStart: start, count: 1 })
    .onConflictDoUpdate({
      target: [rateLimits.bucket, rateLimits.keyHash, rateLimits.windowStart],
      set: { count: sql`${rateLimits.count} + 1` },
    })
    .returning({ count: rateLimits.count })

  const count = rows[0]?.count ?? 1
  const allowed = count <= check.limit
  return {
    allowed,
    remaining: Math.max(0, check.limit - count),
    retryAfter: allowed ? 0 : Math.ceil((start.getTime() + check.windowSeconds * 1000 - now.getTime()) / 1000),
  }
}

/**
 * Consume the limit or throw `429`. The thrown error carries `retryAfter`, which
 * the HTTP layer copies into the `Retry-After` header.
 */
export async function enforceLimit(
  db: Database,
  secret: string,
  check: LimitCheck,
  now: Date = new Date(),
): Promise<LimitResult> {
  const result = await consumeLimit(db, secret, check, now)
  if (!result.allowed) throw rateLimited(result.retryAfter)
  return result
}

/**
 * Cheapest possible "is this key currently locked" probe, used to answer a
 * verify attempt without incrementing the request counter twice. Not used for
 * enforcement, only for the OTP lockout message.
 */
export async function peekLimit(
  db: Database,
  secret: string,
  check: Omit<LimitCheck, 'limit'> & { limit: number },
  now: Date = new Date(),
): Promise<LimitResult> {
  const start = windowStart(now, check.windowSeconds)
  const keyHash = hashIdentifier(secret, `${check.bucket}:${check.key}`)
  const rows = await db
    .select({ count: rateLimits.count })
    .from(rateLimits)
    .where(
      sql`${rateLimits.bucket} = ${check.bucket} and ${rateLimits.keyHash} = ${keyHash} and ${rateLimits.windowStart} = ${start}`,
    )
  const count = rows[0]?.count ?? 0
  return {
    allowed: count < check.limit,
    remaining: Math.max(0, check.limit - count),
    retryAfter:
      count < check.limit ? 0 : Math.ceil((start.getTime() + check.windowSeconds * 1000 - now.getTime()) / 1000),
  }
}

/** Delete windows that ended more than a day ago; called by maintenance. */
export async function sweepRateLimits(db: Database, now: Date = new Date()): Promise<number> {
  const cutoff = new Date(now.getTime() - 24 * 60 * 60 * 1000)
  const result = await db.delete(rateLimits).where(sql`${rateLimits.windowStart} < ${cutoff}`)
  return result.rowCount ?? 0
}
