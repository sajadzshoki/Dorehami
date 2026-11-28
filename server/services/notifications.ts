/**
 * In-app notifications and the transactional Web Push outbox (DOMAIN-MODEL §8).
 *
 * Phase 4 wrote the rows the domain requires. Phase 6 adds:
 *  - a per-type push preference (in-app notifications are always written);
 *  - a `push_deliveries` row for every eligible subscription, written in the
 *    same transaction as the notification (transactional outbox);
 *  - read/unread queries for the notification centre.
 *
 * No provider is called here. The worker in `services/push/dispatch.ts` sends
 * later, so a browser push service being slow or down can never fail a
 * registration, cancellation or event update.
 *
 * Payload rules: ids, enums, timestamps and changed *field values* that the user
 * already had access to. Never another attendee's identity, phone or e-mail,
 * never a message body, and never free text from a request.
 */
import { and, desc, eq, inArray, isNull, sql } from 'drizzle-orm'
import type { Database } from '../utils/db'
import { getAppConfig } from '../utils/config'
import { notificationPreferences, notifications, pushDeliveries, pushSubscriptions } from '../../db/schema'

export const NOTIFICATION_TYPES = [
  'registration.confirmed',
  'registration.cancelled',
  'registration.new',
  'registration.attendee_cancelled',
  'event.material_change',
  'occurrence.cancelled',
  'event.cancelled',
  'event.unpublished',
  'community.join_request',
  'community.membership_decided',
  'community.role_changed',
  'community.approved',
  'community.rejected',
  'organizer.verification_decided',
  'organizer.suspended',
  'post.comment',
  'post.reaction',
  'message.received',
] as const
export type NotificationType = (typeof NOTIFICATION_TYPES)[number]

export interface NotificationEntry {
  userId: string
  type: NotificationType
  payload?: Record<string, unknown>
  linkPath?: string
}

/** Internal paths only; a notification must never become an open redirect (T-21). */
export function safeLinkPath(path: string | undefined): string | null {
  if (!path) return null
  if (path.length > 300) return null
  // Reject scheme-relative, backslash tricks and control characters. The UI
  // renders this only through an internal link, never as raw HTML.
  if (!path.startsWith('/') || path.startsWith('//') || path.includes('\\')) return null
  for (const character of path) {
    const code = character.charCodeAt(0)
    if (code < 32 || code === 127) return null
  }
  return path
}

/** Insert notifications + their push outbox rows in the caller's transaction. */
export async function notify(db: Database, entries: NotificationEntry[]): Promise<void> {
  if (entries.length === 0) return
  const inserted = await db
    .insert(notifications)
    .values(
      entries.slice(0, 500).map((entry) => ({
        userId: entry.userId,
        type: entry.type,
        payload: entry.payload ?? null,
        linkPath: safeLinkPath(entry.linkPath),
      })),
    )
    .returning({ id: notifications.id, userId: notifications.userId, type: notifications.type })
  if (inserted.length === 0 || !getAppConfig().pushEnabled) return

  const userIds = [...new Set(inserted.map((row) => row.userId))]
  const [preferenceRows, subscriptionRows] = await Promise.all([
    db
      .select({
        userId: notificationPreferences.userId,
        type: notificationPreferences.type,
        pushEnabled: notificationPreferences.pushEnabled,
      })
      .from(notificationPreferences)
      .where(inArray(notificationPreferences.userId, userIds)),
    db
      .select({ id: pushSubscriptions.id, userId: pushSubscriptions.userId })
      .from(pushSubscriptions)
      .where(and(inArray(pushSubscriptions.userId, userIds), eq(pushSubscriptions.status, 'active'))),
  ])
  if (subscriptionRows.length === 0) return

  const muted = new Set(
    preferenceRows.filter((preference) => !preference.pushEnabled).map((p) => `${p.userId}:${p.type}`),
  )
  const subscriptionsByUser = new Map<string, string[]>()
  for (const subscription of subscriptionRows) {
    const list = subscriptionsByUser.get(subscription.userId) ?? []
    list.push(subscription.id)
    subscriptionsByUser.set(subscription.userId, list)
  }

  const deliveries: (typeof pushDeliveries.$inferInsert)[] = []
  for (const notification of inserted) {
    if (muted.has(`${notification.userId}:${notification.type}`)) continue
    for (const subscriptionId of subscriptionsByUser.get(notification.userId) ?? []) {
      deliveries.push({ notificationId: notification.id, subscriptionId })
    }
  }
  if (deliveries.length > 0) {
    await db.insert(pushDeliveries).values(deliveries).onConflictDoNothing()
  }
}

export interface NotificationView {
  id: string
  type: string
  payload: Record<string, unknown> | null
  linkPath: string | null
  readAt: string | null
  createdAt: string
}

export async function listNotifications(db: Database, userId: string, limit = 50): Promise<NotificationView[]> {
  const rows = await db
    .select()
    .from(notifications)
    .where(eq(notifications.userId, userId))
    .orderBy(desc(notifications.createdAt))
    .limit(Math.min(Math.max(limit, 1), 100))
  return rows.map((row) => ({
    id: row.id,
    type: row.type,
    payload: row.payload ?? null,
    linkPath: row.linkPath,
    readAt: row.readAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  }))
}

export async function countUnread(db: Database, userId: string): Promise<number> {
  const rows = await db
    .select({ count: sql<number>`count(*)`.mapWith(Number) })
    .from(notifications)
    .where(and(eq(notifications.userId, userId), isNull(notifications.readAt)))
  return rows[0]?.count ?? 0
}

export async function markRead(db: Database, userId: string, ids?: string[]): Promise<number> {
  if (ids?.length) {
    let updated = 0
    for (const id of ids.slice(0, 100)) {
      const result = await db
        .update(notifications)
        .set({ readAt: new Date() })
        .where(and(eq(notifications.userId, userId), eq(notifications.id, id), isNull(notifications.readAt)))
      updated += result.rowCount ?? 0
    }
    return updated
  }
  const result = await db
    .update(notifications)
    .set({ readAt: new Date() })
    .where(and(eq(notifications.userId, userId), isNull(notifications.readAt)))
  return result.rowCount ?? 0
}

/* ------------------------------------------------------------- preferences */

export interface NotificationPreferenceView {
  type: NotificationType
  push: boolean
}

/** Every known type is returned; a missing row means push is enabled. */
export async function getNotificationPreferences(db: Database, userId: string): Promise<NotificationPreferenceView[]> {
  const rows = await db
    .select({ type: notificationPreferences.type, pushEnabled: notificationPreferences.pushEnabled })
    .from(notificationPreferences)
    .where(eq(notificationPreferences.userId, userId))
  const byType = new Map(rows.map((row) => [row.type, row.pushEnabled]))
  return NOTIFICATION_TYPES.map((type) => ({ type, push: byType.get(type) ?? true }))
}

export async function updateNotificationPreferences(
  db: Database,
  userId: string,
  preferences: { type: NotificationType; push: boolean }[],
  now: Date = new Date(),
): Promise<NotificationPreferenceView[]> {
  if (preferences.length > 0) {
    await db
      .insert(notificationPreferences)
      .values(
        preferences.map((preference) => ({
          userId,
          type: preference.type,
          pushEnabled: preference.push,
          updatedAt: now,
        })),
      )
      .onConflictDoUpdate({
        target: [notificationPreferences.userId, notificationPreferences.type],
        set: { pushEnabled: sql`excluded.push_enabled`, updatedAt: now },
      })
  }
  return getNotificationPreferences(db, userId)
}
