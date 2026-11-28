/**
 * Admin user management (DOMAIN-MODEL §9/§10, SECURITY-BASELINE §4).
 *
 * Admin reads are deliberately narrow: display name, masked phone, status,
 * capability summary and aggregate counts. Password hashes, session tokens,
 * full phone numbers and message content never enter this response. Suspension
 * is a single transaction: status change + session revocation + cancellation of
 * future registrations with count-only organizer notices. The organizer's
 * events are never auto-cancelled (that remains a separate, audited choice).
 */
import { and, asc, desc, eq, sql } from 'drizzle-orm'
import { asDatabase, type Database } from '../../utils/db'
import {
  eventOccurrences,
  eventRegistrations,
  events,
  organizerProfiles,
  userProfiles,
  users,
} from '../../../db/schema'
import { apiError } from '../../utils/errors'
import { revokeAllSessions } from '../auth/sessions'
import { record } from '../audit'
import { notify } from '../notifications'
import type { AdminUserRow, AdminUserStatus } from './types'

function maskPhone(phone: string | null): string | null {
  if (!phone) return null
  return `••••${phone.slice(-2)}`
}

const counts = {
  eventCount: sql<number>`(
    select count(*) from ${events}
    where ${events.organizerId} = ${users.id} and ${events.deletedAt} is null
  )`.mapWith(Number),
  registrationCount: sql<number>`(
    select count(*) from ${eventRegistrations}
    where ${eventRegistrations.userId} = ${users.id} and ${eventRegistrations.status} = 'confirmed'
  )`.mapWith(Number),
}

export interface AdminUserFilters {
  q?: string | undefined
  status?: AdminUserStatus | undefined
  role?: 'organizer' | 'admin' | undefined
  page?: number | undefined
  pageSize?: number | undefined
}

export async function listAdminUsers(
  db: Database,
  filters: AdminUserFilters = {},
): Promise<{ items: AdminUserRow[]; total: number; page: number; pageSize: number }> {
  const pageSize = Math.min(Math.max(filters.pageSize ?? 25, 1), 100)
  const page = Math.max(filters.page ?? 1, 1)
  const conditions = []
  if (filters.q) {
    const term = `%${filters.q.trim().slice(0, 80)}%`
    conditions.push(sql`(${userProfiles.displayName} ilike ${term} or ${users.phone} ilike ${term})`)
  }
  if (filters.status) conditions.push(eq(users.status, filters.status))
  if (filters.role === 'organizer') {
    conditions.push(sql`exists (select 1 from organizer_profiles where organizer_profiles.user_id = ${users.id})`)
  }
  if (filters.role === 'admin') conditions.push(eq(users.isPlatformAdmin, true))
  const where = conditions.length ? and(...conditions) : undefined

  const rows = await db
    .select({
      id: users.id,
      phone: users.phone,
      status: users.status,
      isPlatformAdmin: users.isPlatformAdmin,
      createdAt: users.createdAt,
      lastLoginAt: users.lastLoginAt,
      suspendedAt: users.suspendedAt,
      suspendedReason: users.suspendedReason,
      displayName: userProfiles.displayName,
      orgSlug: organizerProfiles.pageSlug,
      trustLevel: organizerProfiles.trustLevel,
      verificationStatus: organizerProfiles.verificationStatus,
      organizerSuspendedAt: organizerProfiles.suspendedAt,
      ...counts,
    })
    .from(users)
    .leftJoin(userProfiles, eq(userProfiles.userId, users.id))
    .leftJoin(organizerProfiles, eq(organizerProfiles.userId, users.id))
    .where(where)
    .orderBy(desc(users.createdAt), asc(users.id))
    .limit(pageSize)
    .offset((page - 1) * pageSize)

  const totalRows = await db
    .select({ count: sql<number>`count(*)`.mapWith(Number) })
    .from(users)
    .leftJoin(userProfiles, eq(userProfiles.userId, users.id))
    .where(where)

  return {
    items: rows.map((row) => ({
      id: row.id,
      displayName: row.displayName ?? '',
      phoneMasked: maskPhone(row.phone),
      status: row.status,
      isPlatformAdmin: row.isPlatformAdmin,
      organizer: row.orgSlug
        ? {
            slug: row.orgSlug,
            trustLevel: row.trustLevel ?? 'new',
            verificationStatus: row.verificationStatus ?? 'unverified',
            suspended: Boolean(row.organizerSuspendedAt),
          }
        : null,
      eventCount: row.eventCount,
      registrationCount: row.registrationCount,
      createdAt: row.createdAt.toISOString(),
      lastLoginAt: row.lastLoginAt?.toISOString() ?? null,
      suspendedAt: row.suspendedAt?.toISOString() ?? null,
      suspendedReason: row.suspendedReason,
    })),
    total: totalRows[0]?.count ?? 0,
    page,
    pageSize,
  }
}

export async function getAdminUser(db: Database, userId: string): Promise<AdminUserRow> {
  const rows = await listAdminUsers(db, { pageSize: 1, page: 1 })
  const found = rows.items.find((item) => item.id === userId)
  if (found) return found
  // `listAdminUsers` is filtered by pagination, so a direct lookup is required.
  const direct = await db
    .select({
      id: users.id,
      phone: users.phone,
      status: users.status,
      isPlatformAdmin: users.isPlatformAdmin,
      createdAt: users.createdAt,
      lastLoginAt: users.lastLoginAt,
      suspendedAt: users.suspendedAt,
      suspendedReason: users.suspendedReason,
      displayName: userProfiles.displayName,
      orgSlug: organizerProfiles.pageSlug,
      trustLevel: organizerProfiles.trustLevel,
      verificationStatus: organizerProfiles.verificationStatus,
      organizerSuspendedAt: organizerProfiles.suspendedAt,
      ...counts,
    })
    .from(users)
    .leftJoin(userProfiles, eq(userProfiles.userId, users.id))
    .leftJoin(organizerProfiles, eq(organizerProfiles.userId, users.id))
    .where(eq(users.id, userId))
    .limit(1)
  const row = direct[0]
  if (!row) throw apiError(404, 'NOT_FOUND')
  return {
    id: row.id,
    displayName: row.displayName ?? '',
    phoneMasked: maskPhone(row.phone),
    status: row.status,
    isPlatformAdmin: row.isPlatformAdmin,
    organizer: row.orgSlug
      ? {
          slug: row.orgSlug,
          trustLevel: row.trustLevel ?? 'new',
          verificationStatus: row.verificationStatus ?? 'unverified',
          suspended: Boolean(row.organizerSuspendedAt),
        }
      : null,
    eventCount: row.eventCount,
    registrationCount: row.registrationCount,
    createdAt: row.createdAt.toISOString(),
    lastLoginAt: row.lastLoginAt?.toISOString() ?? null,
    suspendedAt: row.suspendedAt?.toISOString() ?? null,
    suspendedReason: row.suspendedReason,
  }
}

/**
 * Suspend an account. Self-suspension and suspension of another platform admin
 * are refused: both are irreversible-from-the-UI ways to lock out moderation.
 */
export async function suspendUser(
  db: Database,
  adminUserId: string,
  userId: string,
  reason: string,
  now: Date = new Date(),
): Promise<{ cancelledRegistrations: number; revokedSessions: number }> {
  if (userId === adminUserId) {
    throw apiError(400, 'VALIDATION_FAILED', { reason: 'cannot_suspend_self' })
  }
  return db.transaction(async (tx) => {
    const txDb = asDatabase(tx)
    const rows = await txDb
      .select({ id: users.id, status: users.status, isPlatformAdmin: users.isPlatformAdmin })
      .from(users)
      .where(eq(users.id, userId))
      .for('update')
      .limit(1)
    const row = rows[0]
    if (!row) throw apiError(404, 'NOT_FOUND')
    if (row.isPlatformAdmin) {
      throw apiError(409, 'INVALID_STATE_TRANSITION', { reason: 'cannot_suspend_platform_admin' })
    }
    if (row.status === 'suspended') {
      throw apiError(409, 'INVALID_STATE_TRANSITION', { reason: 'already_suspended' })
    }
    if (row.status === 'deleted') throw apiError(409, 'INVALID_STATE_TRANSITION', { reason: 'deleted' })

    await txDb
      .update(users)
      .set({ status: 'suspended', suspendedAt: now, suspendedReason: reason.trim().slice(0, 500), updatedAt: now })
      .where(eq(users.id, userId))
    const revokedSessions = await revokeAllSessions(txDb, userId, 'account_suspended')

    const registrations = await txDb
      .select({
        id: eventRegistrations.id,
        occurrenceId: eventOccurrences.id,
        eventId: events.id,
        eventTitle: events.title,
      })
      .from(eventRegistrations)
      .innerJoin(eventOccurrences, eq(eventOccurrences.id, eventRegistrations.occurrenceId))
      .innerJoin(events, eq(events.id, eventOccurrences.eventId))
      .where(
        and(
          eq(eventRegistrations.userId, userId),
          eq(eventRegistrations.status, 'confirmed'),
          eq(eventOccurrences.status, 'scheduled'),
          sql`${eventOccurrences.startsAt} > ${now}`,
        ),
      )
      .for('update')

    for (const registration of registrations) {
      await txDb
        .update(eventRegistrations)
        .set({ status: 'cancelled_by_event', cancelledAt: now, updatedAt: now })
        .where(eq(eventRegistrations.id, registration.id))
      await txDb
        .update(eventOccurrences)
        .set({
          registeredCount: sql`greatest(${eventOccurrences.registeredCount} - 1, 0)`,
          updatedAt: now,
        })
        .where(eq(eventOccurrences.id, registration.occurrenceId))
    }

    const notices = new Map<string, { userId: string; eventId: string; eventTitle: string; occurrenceId: string }>()
    for (const registration of registrations) {
      const organizerRows = await txDb
        .select({ organizerId: events.organizerId })
        .from(events)
        .where(eq(events.id, registration.eventId))
        .limit(1)
      const organizerId = organizerRows[0]?.organizerId
      if (!organizerId) continue
      const key = `${organizerId}:${registration.occurrenceId}`
      if (!notices.has(key)) {
        notices.set(key, {
          userId: organizerId,
          eventId: registration.eventId,
          eventTitle: registration.eventTitle,
          occurrenceId: registration.occurrenceId,
        })
      }
    }
    await notify(
      txDb,
      [...notices.values()].map((notice) => ({
        userId: notice.userId,
        type: 'registration.attendee_cancelled' as const,
        payload: {
          eventId: notice.eventId,
          eventTitle: notice.eventTitle,
          occurrenceId: notice.occurrenceId,
        },
        linkPath: `/organizer/events/${notice.eventId}`,
      })),
    )

    await record(txDb, {
      actorUserId: adminUserId,
      action: 'admin.user_suspended',
      targetType: 'user',
      targetId: userId,
      metadata: {
        cancelledRegistrations: registrations.length,
        revokedLogins: revokedSessions,
        hasExplanation: Boolean(reason.trim()),
      },
    })
    return { cancelledRegistrations: registrations.length, revokedSessions }
  })
}

export async function restoreUser(
  db: Database,
  adminUserId: string,
  userId: string,
  now: Date = new Date(),
): Promise<void> {
  const rows = await db
    .update(users)
    .set({ status: 'active', suspendedAt: null, suspendedReason: null, updatedAt: now })
    .where(and(eq(users.id, userId), eq(users.status, 'suspended')))
    .returning({ id: users.id })
  if (rows.length === 0) {
    const exists = await db.select({ id: users.id }).from(users).where(eq(users.id, userId)).limit(1)
    if (!exists[0]) throw apiError(404, 'NOT_FOUND')
    throw apiError(409, 'INVALID_STATE_TRANSITION', { reason: 'not_suspended' })
  }
  await record(db, {
    actorUserId: adminUserId,
    action: 'admin.user_restored',
    targetType: 'user',
    targetId: userId,
  })
}
