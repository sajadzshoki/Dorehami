/**
 * Background Web Push dispatch with bounded retries.
 *
 * Delivery is at-least-once: the row is claimed before the provider call and
 * marked only after the provider responds. A crash between those points can
 * produce a duplicate notification (the same `tag` replaces the visible one),
 * never a lost domain write. `sent` means the push service accepted the message;
 * it is not a claim that the user saw it.
 */
import { and, asc, eq, inArray, lt, lte, sql } from 'drizzle-orm'
import type { Database } from '../../utils/db'
import { getAppConfig } from '../../utils/config'
import {
  notificationPreferences,
  notifications,
  pushDeliveries,
  pushSubscriptions,
  userProfiles,
  users,
} from '../../../db/schema'
import { buildPushContent } from './content'
import { isAllowedPushEndpoint } from './subscriptions'
import { getPushProvider } from './provider'

/** Seconds between attempts 1→2, 2→3. A later attempt uses the last value. */
const RETRY_DELAYS = [60, 300] as const

export interface DispatchSummary {
  processed: number
  sent: number
  failed: number
  exhausted: number
  skipped: number
}

interface ClaimedDelivery {
  id: string
  attempts: number
  notificationId: string
  subscriptionId: string
  endpoint: string
  p256dh: string
  auth: string
  type: string
  payload: Record<string, unknown> | null
  linkPath: string | null
  locale: string | null
  pushEnabled: boolean | null
}

/**
 * Claim and deliver at most `limit` due rows. Provider errors are recorded and
 * returned, never thrown, so the scheduler and core request path stay healthy.
 */
export async function processPushQueue(
  db: Database,
  options: { now?: Date; limit?: number } = {},
): Promise<DispatchSummary> {
  const now = options.now ?? new Date()
  const limit = Math.min(Math.max(options.limit ?? 50, 1), 200)
  const summary: DispatchSummary = { processed: 0, sent: 0, failed: 0, exhausted: 0, skipped: 0 }
  const provider = getPushProvider()
  if (!provider) return summary

  const claimed = await db.transaction(async (tx) => {
    const txDb = tx as unknown as Database
    // Recover rows abandoned by a crash between claim and result. Delivery is
    // at-least-once; a duplicate is preferable to a row stuck in `sending`.
    const staleBefore = new Date(now.getTime() - 10 * 60 * 1000)
    await txDb
      .update(pushDeliveries)
      .set({ status: 'pending', updatedAt: now })
      .where(and(eq(pushDeliveries.status, 'sending'), lt(pushDeliveries.updatedAt, staleBefore)))
    const due = await txDb
      .select({ id: pushDeliveries.id })
      .from(pushDeliveries)
      .innerJoin(pushSubscriptions, eq(pushSubscriptions.id, pushDeliveries.subscriptionId))
      .where(
        and(
          eq(pushDeliveries.status, 'pending'),
          lte(pushDeliveries.nextAttemptAt, now),
          eq(pushSubscriptions.status, 'active'),
        ),
      )
      .orderBy(asc(pushDeliveries.nextAttemptAt))
      .limit(limit)
      .for('update', { skipLocked: true })
    if (due.length === 0) return []
    const ids = due.map((row) => row.id)
    await txDb.update(pushDeliveries).set({ status: 'sending', updatedAt: now }).where(inArray(pushDeliveries.id, ids))
    return txDb
      .select({
        id: pushDeliveries.id,
        attempts: pushDeliveries.attempts,
        notificationId: pushDeliveries.notificationId,
        subscriptionId: pushDeliveries.subscriptionId,
        endpoint: pushSubscriptions.endpoint,
        p256dh: pushSubscriptions.p256dh,
        auth: pushSubscriptions.auth,
        type: notifications.type,
        payload: notifications.payload,
        linkPath: notifications.linkPath,
        locale: userProfiles.localePref,
        pushEnabled: notificationPreferences.pushEnabled,
      })
      .from(pushDeliveries)
      .innerJoin(notifications, eq(notifications.id, pushDeliveries.notificationId))
      .innerJoin(pushSubscriptions, eq(pushSubscriptions.id, pushDeliveries.subscriptionId))
      .innerJoin(users, eq(users.id, notifications.userId))
      .leftJoin(userProfiles, eq(userProfiles.userId, users.id))
      .leftJoin(
        notificationPreferences,
        and(
          eq(notificationPreferences.userId, notifications.userId),
          eq(notificationPreferences.type, notifications.type),
        ),
      )
      .where(inArray(pushDeliveries.id, ids))
  })
  if (claimed.length === 0) return summary

  const current = getAppConfig()
  for (const delivery of claimed as ClaimedDelivery[]) {
    summary.processed += 1
    if (delivery.pushEnabled === false) {
      summary.skipped += 1
      await db
        .update(pushDeliveries)
        .set({
          status: 'exhausted',
          lastError: 'preference_disabled',
          lastAttemptAt: now,
          updatedAt: now,
        })
        .where(eq(pushDeliveries.id, delivery.id))
      continue
    }

    if (!isAllowedPushEndpoint(delivery.endpoint)) {
      // A row written before the allow-list existed (or by a compromised
      // database) must never become an outbound request.
      summary.exhausted += 1
      await db
        .update(pushDeliveries)
        .set({
          status: 'exhausted',
          lastError: 'endpoint_not_allowed',
          lastAttemptAt: now,
          updatedAt: now,
        })
        .where(eq(pushDeliveries.id, delivery.id))
      continue
    }

    const content = buildPushContent(delivery.type, delivery.payload, delivery.locale)
    let result
    try {
      result = await provider.send(
        { endpoint: delivery.endpoint, p256dh: delivery.p256dh, auth: delivery.auth },
        { ...content, url: delivery.linkPath ?? '/', tag: `dorehami-${delivery.notificationId}` },
      )
    } catch {
      // The port promises no throws; a broken adapter still must not wedge the
      // queue. Record a transient network failure and retry with backoff.
      result = { status: 'failed' as const }
    }

    if (result.status === 'sent') {
      summary.sent += 1
      await db
        .update(pushDeliveries)
        .set({
          status: 'sent',
          attempts: sql`${pushDeliveries.attempts} + 1`,
          sentAt: now,
          lastAttemptAt: now,
          lastStatus: result.statusCode,
          lastError: null,
          updatedAt: now,
        })
        .where(eq(pushDeliveries.id, delivery.id))
      await db
        .update(pushSubscriptions)
        .set({ lastSuccessAt: now, failureCount: 0, updatedAt: now })
        .where(eq(pushSubscriptions.id, delivery.subscriptionId))
      continue
    }

    if (result.status === 'gone') {
      summary.exhausted += 1
      await db
        .update(pushDeliveries)
        .set({
          status: 'exhausted',
          attempts: sql`${pushDeliveries.attempts} + 1`,
          lastAttemptAt: now,
          lastStatus: result.statusCode,
          lastError: 'gone',
          updatedAt: now,
        })
        .where(eq(pushDeliveries.id, delivery.id))
      await db
        .update(pushSubscriptions)
        .set({
          status: 'revoked',
          revokedAt: now,
          lastFailureAt: now,
          failureCount: sql`${pushSubscriptions.failureCount} + 1`,
          updatedAt: now,
        })
        .where(eq(pushSubscriptions.id, delivery.subscriptionId))
      // Anything else queued for this dead endpoint must not be retried.
      await db
        .update(pushDeliveries)
        .set({ status: 'exhausted', lastError: 'gone', updatedAt: now })
        .where(and(eq(pushDeliveries.subscriptionId, delivery.subscriptionId), eq(pushDeliveries.status, 'pending')))
      continue
    }

    const attempts = delivery.attempts + 1
    const exhausted = attempts >= current.pushMaxAttempts
    const delay = Math.max(
      RETRY_DELAYS[Math.min(attempts - 1, RETRY_DELAYS.length - 1)] ?? 300,
      result.retryAfterSeconds ?? 0,
    )
    if (exhausted) summary.exhausted += 1
    else summary.failed += 1
    await db
      .update(pushDeliveries)
      .set({
        status: exhausted ? 'exhausted' : 'pending',
        attempts,
        nextAttemptAt: exhausted ? now : new Date(now.getTime() + delay * 1000),
        lastAttemptAt: now,
        lastStatus: result.statusCode ?? null,
        lastError: result.statusCode ? `http_${result.statusCode}` : 'network',
        updatedAt: now,
      })
      .where(eq(pushDeliveries.id, delivery.id))
    await db
      .update(pushSubscriptions)
      .set({
        failureCount: sql`${pushSubscriptions.failureCount} + 1`,
        lastFailureAt: now,
        updatedAt: now,
      })
      .where(eq(pushSubscriptions.id, delivery.subscriptionId))
  }
  return summary
}
