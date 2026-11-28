/**
 * In-app notifications (DOMAIN-MODEL §8).
 *
 * Phase 4 writes the rows that the domain requires — a registration, a
 * cancellation, a material change — and exposes a read endpoint. Phase 6 adds
 * push delivery, preferences and the notification centre UI; nothing here
 * depends on those existing.
 *
 * Payload rules: ids, enums, timestamps and changed *field values* that the user
 * already had access to. Never another attendee's identity, phone or e-mail, and
 * never free text from a request.
 */
import { and, desc, eq, isNull } from 'drizzle-orm'
import type { Database } from '../utils/db'
import { notifications } from '../../db/schema'

export const NOTIFICATION_TYPES = [
  'registration.confirmed',
  'registration.cancelled',
  'registration.new',
  'registration.attendee_cancelled',
  'event.material_change',
  'occurrence.cancelled',
  'event.cancelled',
  'community.join_request',
  'community.membership_decided',
  'community.role_changed',
  'community.approved',
  'community.rejected',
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
  if (!path.startsWith('/') || path.startsWith('//')) return null
  return path.slice(0, 300)
}

export async function notify(db: Database, entries: NotificationEntry[]): Promise<void> {
  if (entries.length === 0) return
  await db.insert(notifications).values(
    entries.slice(0, 500).map((entry) => ({
      userId: entry.userId,
      type: entry.type,
      payload: entry.payload ?? null,
      linkPath: safeLinkPath(entry.linkPath),
    })),
  )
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

export async function markRead(db: Database, userId: string, ids?: string[]): Promise<number> {
  const predicate = ids?.length
    ? and(eq(notifications.userId, userId), isNull(notifications.readAt), eq(notifications.id, ids[0] as string))
    : and(eq(notifications.userId, userId), isNull(notifications.readAt))
  // One row at a time when ids are given; the list is bounded by the client.
  let updated = 0
  if (ids?.length) {
    for (const id of ids.slice(0, 100)) {
      const result = await db
        .update(notifications)
        .set({ readAt: new Date() })
        .where(and(eq(notifications.userId, userId), eq(notifications.id, id), isNull(notifications.readAt)))
      updated += result.rowCount ?? 0
    }
    return updated
  }
  const result = await db.update(notifications).set({ readAt: new Date() }).where(predicate)
  return result.rowCount ?? 0
}
