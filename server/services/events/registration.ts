/**
 * Registration and cancellation (DOMAIN-MODEL §5–6, ADR-0008).
 *
 * The capacity invariant is enforced in one place: a transaction that locks the
 * occurrence row, re-reads its counter, refuses a duplicate or a full session,
 * inserts the registration and increments the counter. Two requests racing for
 * the last spot serialize on the row lock; the loser sees `EVENT_FULL`, never a
 * negative free-seat count and never an eleventh attendee in a ten-seat event.
 *
 * The partial unique index on (occurrence_id, user_id) WHERE confirmed is the
 * database-level duplicate guard, and the counter update carries a
 * `registered_count < capacity` predicate as a second line of defence.
 *
 * Registration is not attendance: nothing here writes an attendance record, and
 * attendee names are only exposed through the privacy-filtered read below.
 */
import { and, asc, desc, eq, sql } from 'drizzle-orm'
import { asDatabase, isUniqueViolation, type Database } from '../../utils/db'
import { eventOccurrences, eventRegistrations, events, userProfiles, type RegistrationStatus } from '../../../db/schema'
import { apiError } from '../../utils/errors'
import { record } from '../audit'
import { notify } from '../notifications'
import { loadEventBundles, toEventSummary, toOccurrenceView } from './views'
import type { EventSummary, OccurrenceView } from './types'
import { dateInZone } from './time'

export interface RegistrationView {
  id: string
  status: RegistrationStatus
  registeredAt: string
  cancelledAt: string | null
  canCancel: boolean
  occurrence: OccurrenceView
  event: EventSummary
}

export interface AttendanceView {
  occurrenceId: string
  capacity: number
  registeredCount: number
  namesVisible: boolean
  attendees: { displayName: string }[]
}

async function loadLockedOccurrence(db: Database, occurrenceId: string) {
  const rows = await db
    .select({ occurrence: eventOccurrences, event: events })
    .from(eventOccurrences)
    .innerJoin(events, eq(events.id, eventOccurrences.eventId))
    .where(eq(eventOccurrences.id, occurrenceId))
    .for('update')
  const row = rows[0]
  if (!row) throw apiError(404, 'NOT_FOUND')
  return row
}

export async function registerForOccurrence(
  db: Database,
  userId: string,
  occurrenceId: string,
  now: Date = new Date(),
): Promise<{ registrationId: string; occurrence: OccurrenceView }> {
  return db.transaction(async (tx) => {
    const txDb = asDatabase(tx)
    const { occurrence, event } = await loadLockedOccurrence(txDb, occurrenceId)

    if (event.publicationStatus !== 'published' || event.deletedAt) {
      throw apiError(409, 'INVALID_STATE_TRANSITION', { reason: 'event_not_open' })
    }
    if (occurrence.status !== 'scheduled') {
      throw apiError(409, 'INVALID_STATE_TRANSITION', { reason: 'occurrence_cancelled' })
    }
    if (occurrence.startsAt.getTime() <= now.getTime()) {
      throw apiError(409, 'REGISTRATION_CLOSED')
    }

    const existing = await txDb
      .select({ id: eventRegistrations.id, status: eventRegistrations.status })
      .from(eventRegistrations)
      .where(and(eq(eventRegistrations.occurrenceId, occurrenceId), eq(eventRegistrations.userId, userId)))
      .orderBy(desc(eventRegistrations.registeredAt))
      .limit(1)
    if (existing[0]?.status === 'confirmed') throw apiError(409, 'ALREADY_REGISTERED')

    if (occurrence.registeredCount >= occurrence.capacity) throw apiError(409, 'EVENT_FULL')

    let registrationId: string
    try {
      const inserted = await txDb
        .insert(eventRegistrations)
        .values({
          occurrenceId,
          userId,
          status: 'confirmed',
          registeredAt: now,
          createdAt: now,
          updatedAt: now,
        })
        .returning({ id: eventRegistrations.id })
      const row = inserted[0]
      if (!row) throw new Error('registration insert returned no row')
      registrationId = row.id
    } catch (error) {
      if (isUniqueViolation(error, 'event_registrations_active_unique')) {
        throw apiError(409, 'ALREADY_REGISTERED')
      }
      throw error
    }

    const incremented = await txDb
      .update(eventOccurrences)
      .set({
        registeredCount: sql`${eventOccurrences.registeredCount} + 1`,
        updatedAt: now,
      })
      .where(
        and(
          eq(eventOccurrences.id, occurrenceId),
          sql`${eventOccurrences.registeredCount} < ${eventOccurrences.capacity}`,
        ),
      )
      .returning({ id: eventOccurrences.id })
    if (incremented.length === 0) throw apiError(409, 'EVENT_FULL')

    await notify(txDb, [
      {
        userId,
        type: 'registration.confirmed',
        payload: {
          eventId: event.id,
          eventTitle: event.title,
          occurrenceId,
          startsAt: occurrence.startsAt.toISOString(),
        },
        linkPath: `/events/${event.slug}`,
      },
      {
        userId: event.organizerId,
        type: 'registration.new',
        // Count only: the organizer gets a number here, not an identity. The
        // attendee list is a separate, privacy-filtered read.
        payload: {
          eventId: event.id,
          eventTitle: event.title,
          occurrenceId,
          registeredCount: occurrence.registeredCount + 1,
        },
        linkPath: `/organizer/events/${event.id}`,
      },
    ])

    await record(txDb, {
      actorUserId: userId,
      action: 'registration.created',
      targetType: 'occurrence',
      targetId: occurrenceId,
      metadata: { eventId: event.id },
    })

    const bundles = await loadEventBundles(txDb, [event.id], userId)
    const bundle = bundles.get(event.id)
    const fresh = bundle?.occurrences.find((item) => item.id === occurrenceId)
    if (!bundle || !fresh) throw new Error('registration committed but occurrence is missing')
    return { registrationId, occurrence: toOccurrenceView(bundle, fresh, userId) }
  })
}

export async function cancelRegistration(
  db: Database,
  userId: string,
  registrationId: string,
  now: Date = new Date(),
): Promise<{ registrationId: string; status: RegistrationStatus }> {
  return db.transaction(async (tx) => {
    const txDb = asDatabase(tx)
    const rows = await txDb
      .select({ registration: eventRegistrations, occurrence: eventOccurrences, event: events })
      .from(eventRegistrations)
      .innerJoin(eventOccurrences, eq(eventOccurrences.id, eventRegistrations.occurrenceId))
      .innerJoin(events, eq(events.id, eventOccurrences.eventId))
      .where(eq(eventRegistrations.id, registrationId))
      .for('update')
    const row = rows[0]
    if (!row) throw apiError(404, 'NOT_FOUND')
    if (row.registration.userId !== userId) throw apiError(403, 'FORBIDDEN')

    if (row.registration.status === 'cancelled_by_user') {
      return { registrationId, status: row.registration.status }
    }
    if (row.registration.status === 'cancelled_by_event') {
      throw apiError(409, 'INVALID_STATE_TRANSITION', { reason: 'cancelled_by_event' })
    }
    if (row.occurrence.startsAt.getTime() <= now.getTime()) {
      throw apiError(409, 'REGISTRATION_CLOSED')
    }

    await txDb
      .update(eventRegistrations)
      .set({ status: 'cancelled_by_user', cancelledAt: now, updatedAt: now })
      .where(eq(eventRegistrations.id, registrationId))

    await txDb
      .update(eventOccurrences)
      .set({
        registeredCount: sql`greatest(${eventOccurrences.registeredCount} - 1, 0)`,
        updatedAt: now,
      })
      .where(eq(eventOccurrences.id, row.occurrence.id))

    await notify(txDb, [
      {
        userId,
        type: 'registration.cancelled',
        payload: {
          eventId: row.event.id,
          eventTitle: row.event.title,
          occurrenceId: row.occurrence.id,
          startsAt: row.occurrence.startsAt.toISOString(),
        },
        linkPath: `/events/${row.event.slug}`,
      },
      {
        userId: row.event.organizerId,
        type: 'registration.attendee_cancelled',
        payload: { eventId: row.event.id, eventTitle: row.event.title, occurrenceId: row.occurrence.id },
        linkPath: `/organizer/events/${row.event.id}`,
      },
    ])

    await record(txDb, {
      actorUserId: userId,
      action: 'registration.cancelled',
      targetType: 'occurrence',
      targetId: row.occurrence.id,
      metadata: { eventId: row.event.id },
    })

    return { registrationId, status: 'cancelled_by_user' as RegistrationStatus }
  })
}

/** The registrations page: everything the user holds, upcoming first. */
export async function listMyRegistrations(
  db: Database,
  userId: string,
  now: Date = new Date(),
): Promise<RegistrationView[]> {
  const rows = await db
    .select({ registration: eventRegistrations, occurrence: eventOccurrences, eventId: events.id })
    .from(eventRegistrations)
    .innerJoin(eventOccurrences, eq(eventOccurrences.id, eventRegistrations.occurrenceId))
    .innerJoin(events, eq(events.id, eventOccurrences.eventId))
    .where(eq(eventRegistrations.userId, userId))
    .orderBy(desc(eventRegistrations.registeredAt))
    .limit(100)

  const eventIds = [...new Set(rows.map((row) => row.eventId))]
  const bundles = await loadEventBundles(db, eventIds, userId)

  const views: RegistrationView[] = []
  for (const row of rows) {
    const bundle = bundles.get(row.eventId)
    if (!bundle) continue
    const occurrence = bundle.occurrences.find((item) => item.id === row.occurrence.id) ?? row.occurrence
    views.push({
      id: row.registration.id,
      status: row.registration.status,
      registeredAt: row.registration.registeredAt.toISOString(),
      cancelledAt: row.registration.cancelledAt?.toISOString() ?? null,
      canCancel:
        row.registration.status === 'confirmed' &&
        occurrence.status === 'scheduled' &&
        occurrence.startsAt.getTime() > now.getTime(),
      occurrence: toOccurrenceView(bundle, occurrence, userId),
      event: toEventSummary(bundle, now, userId),
    })
  }

  return views.sort((left, right) => {
    const leftPast = new Date(left.occurrence.startsAt).getTime() < now.getTime()
    const rightPast = new Date(right.occurrence.startsAt).getTime() < now.getTime()
    if (leftPast !== rightPast) return leftPast ? 1 : -1
    return leftPast
      ? new Date(right.occurrence.startsAt).getTime() - new Date(left.occurrence.startsAt).getTime()
      : new Date(left.occurrence.startsAt).getTime() - new Date(right.occurrence.startsAt).getTime()
  })
}

/**
 * Attendee list with the privacy matrix applied (DOMAIN-MODEL §11):
 *  - the organizer sees names of attendees who allow it, never phones;
 *  - a confirmed attendee sees the same list;
 *  - `hidden` attendees are counted in `registeredCount` but never listed.
 */
export async function listAttendees(db: Database, viewerId: string, occurrenceId: string): Promise<AttendanceView> {
  const rows = await db
    .select({ occurrence: eventOccurrences, organizerId: events.organizerId })
    .from(eventOccurrences)
    .innerJoin(events, eq(events.id, eventOccurrences.eventId))
    .where(eq(eventOccurrences.id, occurrenceId))
    .limit(1)
  const row = rows[0]
  if (!row) throw apiError(404, 'NOT_FOUND')

  const isOrganizer = row.organizerId === viewerId
  if (!isOrganizer) {
    const mine = await db
      .select({ id: eventRegistrations.id })
      .from(eventRegistrations)
      .where(
        and(
          eq(eventRegistrations.occurrenceId, occurrenceId),
          eq(eventRegistrations.userId, viewerId),
          eq(eventRegistrations.status, 'confirmed'),
        ),
      )
      .limit(1)
    if (mine.length === 0) throw apiError(403, 'FORBIDDEN', { reason: 'participants_only' })
  }

  const attendeeRows = await db
    .select({
      displayName: userProfiles.displayName,
      visibility: userProfiles.attendeeListVisibility,
    })
    .from(eventRegistrations)
    .leftJoin(userProfiles, eq(userProfiles.userId, eventRegistrations.userId))
    .where(and(eq(eventRegistrations.occurrenceId, occurrenceId), eq(eventRegistrations.status, 'confirmed')))
    .orderBy(asc(eventRegistrations.registeredAt))

  // A signed-up user who has not completed onboarding has no profile row yet.
  // They still hold a registration, so they appear under a neutral label rather
  // than being silently dropped from the list (and from the count's meaning).
  const attendees = attendeeRows
    .filter((attendee) => attendee.visibility !== 'hidden')
    .map((attendee) => ({
      displayName: attendee.displayName?.trim() || 'عضو دورهمی',
    }))

  return {
    occurrenceId,
    capacity: row.occurrence.capacity,
    registeredCount: row.occurrence.registeredCount,
    namesVisible: attendees.length > 0,
    attendees,
  }
}

/** Recompute counters from rows; used by an admin repair path and tests. */
export async function registrationStats(db: Database, occurrenceId: string) {
  const rows = await db.select().from(eventOccurrences).where(eq(eventOccurrences.id, occurrenceId)).limit(1)
  if (!rows[0]) return null
  const confirmed = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(eventRegistrations)
    .where(and(eq(eventRegistrations.occurrenceId, occurrenceId), eq(eventRegistrations.status, 'confirmed')))
  return {
    capacity: rows[0].capacity,
    counter: rows[0].registeredCount,
    confirmed: Number(confirmed[0]?.count ?? 0),
  }
}

/** Kept for symmetry with the domain's "one registration per occurrence" rule. */
export async function registrationsForOccurrence(db: Database, occurrenceId: string) {
  return db
    .select({ userId: eventRegistrations.userId, status: eventRegistrations.status })
    .from(eventRegistrations)
    .where(eq(eventRegistrations.occurrenceId, occurrenceId))
    .orderBy(asc(eventRegistrations.registeredAt))
}

/** Timezone-aware local date of a registration, used by the UI. */
export function registrationLocalDate(startsAt: string, timezone: string): string {
  return dateInZone(new Date(startsAt), timezone)
}
