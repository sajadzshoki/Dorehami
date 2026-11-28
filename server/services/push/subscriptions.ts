/** PushSubscription lifecycle. Endpoints are capabilities and are never logged. */
import { and, desc, eq } from 'drizzle-orm'
import type { Database } from '../../utils/db'
import { pushDeliveries, pushSubscriptions } from '../../../db/schema'
import { apiError } from '../../utils/errors'

/**
 * Hosts a real browser push service uses. The endpoint is a user-supplied URL
 * that this server later POSTs to, so accepting an arbitrary https host would be
 * an SSRF primitive (including an internal TLS service or a DNS name that later
 * resolves privately). The allow-list is deliberately narrow; a self-hosted push
 * service would need an explicit code change and review.
 */
const PUSH_PROVIDER_HOSTS = [
  'fcm.googleapis.com',
  'android.googleapis.com',
  'updates.push.services.mozilla.com',
  'web.push.apple.com',
  'notify.windows.com',
] as const

export function isAllowedPushEndpoint(endpoint: string): boolean {
  let host: string
  try {
    const url = new URL(endpoint)
    if (url.protocol !== 'https:') return false
    host = url.hostname.toLowerCase()
  } catch {
    return false
  }
  if (!host || host === 'localhost' || host.endsWith('.localhost')) return false
  return PUSH_PROVIDER_HOSTS.some((suffix) => host === suffix || host.endsWith(`.${suffix}`))
}

export interface PushSubscriptionView {
  endpoint: string
  status: 'active' | 'revoked'
  createdAt: string
  lastSuccessAt: string | null
}

export async function listPushSubscriptions(db: Database, userId: string): Promise<PushSubscriptionView[]> {
  const rows = await db
    .select()
    .from(pushSubscriptions)
    .where(eq(pushSubscriptions.userId, userId))
    .orderBy(desc(pushSubscriptions.createdAt))
  return rows.map((row) => ({
    endpoint: row.endpoint,
    status: row.status as 'active' | 'revoked',
    createdAt: row.createdAt.toISOString(),
    lastSuccessAt: row.lastSuccessAt?.toISOString() ?? null,
  }))
}

export async function savePushSubscription(
  db: Database,
  userId: string,
  input: { endpoint: string; keys: { p256dh: string; auth: string } },
  now: Date = new Date(),
): Promise<{ created: boolean }> {
  if (!isAllowedPushEndpoint(input.endpoint)) {
    throw apiError(400, 'VALIDATION_FAILED', { fields: { endpoint: 'unsupported_push_service' } })
  }
  const existing = await db
    .select({ id: pushSubscriptions.id, userId: pushSubscriptions.userId })
    .from(pushSubscriptions)
    .where(eq(pushSubscriptions.endpoint, input.endpoint))
    .limit(1)
  if (existing[0] && existing[0].userId !== userId) {
    // A push endpoint belongs to exactly one account. Do not reveal whose.
    throw apiError(409, 'INVALID_STATE_TRANSITION', { reason: 'endpoint_taken' })
  }
  if (existing[0]) {
    await db
      .update(pushSubscriptions)
      .set({
        p256dh: input.keys.p256dh,
        auth: input.keys.auth,
        status: 'active',
        revokedAt: null,
        updatedAt: now,
      })
      .where(eq(pushSubscriptions.id, existing[0].id))
    return { created: false }
  }
  await db.insert(pushSubscriptions).values({
    userId,
    endpoint: input.endpoint,
    p256dh: input.keys.p256dh,
    auth: input.keys.auth,
    status: 'active',
    createdAt: now,
    updatedAt: now,
  })
  return { created: true }
}

/** Revoke every subscription owned by a user (account deletion/suspension). */
export async function revokeAllPushSubscriptions(
  db: Database,
  userId: string,
  now: Date = new Date(),
): Promise<number> {
  const rows = await db
    .select({ id: pushSubscriptions.id })
    .from(pushSubscriptions)
    .where(and(eq(pushSubscriptions.userId, userId), eq(pushSubscriptions.status, 'active')))
  if (rows.length === 0) return 0
  const ids = rows.map((row) => row.id)
  await db
    .update(pushSubscriptions)
    .set({ status: 'revoked', revokedAt: now, updatedAt: now })
    .where(and(eq(pushSubscriptions.userId, userId), eq(pushSubscriptions.status, 'active')))
  for (const id of ids) {
    await db
      .update(pushDeliveries)
      .set({ status: 'exhausted', lastError: 'account_deleted', updatedAt: now })
      .where(and(eq(pushDeliveries.subscriptionId, id), eq(pushDeliveries.status, 'pending')))
  }
  return ids.length
}

export async function revokePushSubscription(db: Database, userId: string, endpoint: string): Promise<number> {
  const now = new Date()
  const rows = await db
    .select({ id: pushSubscriptions.id })
    .from(pushSubscriptions)
    .where(and(eq(pushSubscriptions.userId, userId), eq(pushSubscriptions.endpoint, endpoint)))
  if (rows.length === 0) return 0
  const id = rows[0]!.id
  await db
    .update(pushSubscriptions)
    .set({ status: 'revoked', revokedAt: now, updatedAt: now })
    .where(eq(pushSubscriptions.id, id))
  await db
    .update(pushDeliveries)
    .set({ status: 'exhausted', lastError: 'revoked', updatedAt: now })
    .where(and(eq(pushDeliveries.subscriptionId, id), eq(pushDeliveries.status, 'pending')))
  return rows.length
}
