/**
 * Organizer registration overview (FR-ORG, DOMAIN-MODEL §11).
 *
 * This is a read-only operational view, not an export: one owned event, its
 * occurrences, aggregate counters and the display names each attendee's own
 * privacy setting permits. Phones, account ids and hidden identities are never
 * included. Only the event owner can ask; an admin has no bulk-attendee path.
 */
import { and, asc, eq, sql } from 'drizzle-orm'
import type { Database } from '../../utils/db'
import { communityMemberships, eventOccurrences, eventRegistrations, events, userProfiles } from '../../../db/schema'
import { apiError } from '../../utils/errors'
import { loadEventRow } from './events'

export interface OrganizerAttendee {
  displayName: string | null
}

export interface OrganizerOccurrenceOverview {
  id: string
  startsAt: string
  endsAt: string
  status: 'scheduled' | 'cancelled'
  capacity: number
  registeredCount: number
  cancelledCount: number
  hiddenCount: number
  namesVisible: boolean
  attendees: OrganizerAttendee[]
}

export interface OrganizerRegistrationOverview {
  event: {
    id: string
    slug: string
    title: string
    status: 'draft' | 'pending_review' | 'published' | 'rejected' | 'unpublished' | 'cancelled'
    timezone: string
  }
  stats: {
    occurrences: number
    upcomingOccurrences: number
    confirmed: number
    cancelledByUser: number
    cancelledByEvent: number
    capacity: number
    /** Confirmed / capacity across occurrences that are still scheduled and future. */
    fillRate: number
  }
  occurrences: OrganizerOccurrenceOverview[]
}

export async function getOrganizerRegistrationOverview(
  db: Database,
  ownerId: string,
  eventId: string,
  now: Date = new Date(),
): Promise<OrganizerRegistrationOverview> {
  const event = await loadEventRow(db, eventId)
  if (event.organizerId !== ownerId) throw apiError(403, 'FORBIDDEN')

  const occurrences = await db
    .select()
    .from(eventOccurrences)
    .where(eq(eventOccurrences.eventId, eventId))
    .orderBy(asc(eventOccurrences.startsAt))

  const rows = await db
    .select({
      occurrenceId: eventRegistrations.occurrenceId,
      status: eventRegistrations.status,
      displayName: userProfiles.displayName,
      visibility: userProfiles.attendeeListVisibility,
    })
    .from(eventRegistrations)
    .leftJoin(userProfiles, eq(userProfiles.userId, eventRegistrations.userId))
    .innerJoin(eventOccurrences, eq(eventOccurrences.id, eventRegistrations.occurrenceId))
    .where(eq(eventOccurrences.eventId, eventId))
    .orderBy(asc(eventRegistrations.registeredAt))

  const byOccurrence = new Map<string, typeof rows>()
  for (const row of rows) {
    const list = byOccurrence.get(row.occurrenceId) ?? []
    list.push(row)
    byOccurrence.set(row.occurrenceId, list)
  }

  let confirmed = 0
  let cancelledByUser = 0
  let cancelledByEvent = 0
  let futureCapacity = 0
  let futureConfirmed = 0
  let upcomingOccurrences = 0

  const views = occurrences.map((occurrence): OrganizerOccurrenceOverview => {
    const entries = byOccurrence.get(occurrence.id) ?? []
    const confirmedEntries = entries.filter((entry) => entry.status === 'confirmed')
    const visible = confirmedEntries.filter((entry) => entry.visibility !== 'hidden')
    const hiddenCount = confirmedEntries.length - visible.length
    confirmed += confirmedEntries.length
    cancelledByUser += entries.filter((entry) => entry.status === 'cancelled_by_user').length
    cancelledByEvent += entries.filter((entry) => entry.status === 'cancelled_by_event').length
    const future = occurrence.status === 'scheduled' && occurrence.startsAt.getTime() > now.getTime()
    if (future) {
      upcomingOccurrences += 1
      futureCapacity += occurrence.capacity
      futureConfirmed += occurrence.registeredCount
    }
    return {
      id: occurrence.id,
      startsAt: occurrence.startsAt.toISOString(),
      endsAt: occurrence.endsAt.toISOString(),
      status: occurrence.status,
      capacity: occurrence.capacity,
      registeredCount: occurrence.registeredCount,
      cancelledCount: entries.filter((entry) => entry.status !== 'confirmed').length,
      hiddenCount,
      namesVisible: visible.length > 0,
      attendees: visible.map((entry) => ({ displayName: entry.displayName?.trim() || null })),
    }
  })

  return {
    event: {
      id: event.id,
      slug: event.slug,
      title: event.title,
      status: event.publicationStatus,
      timezone: event.timezone,
    },
    stats: {
      occurrences: occurrences.length,
      upcomingOccurrences,
      confirmed,
      cancelledByUser,
      cancelledByEvent,
      capacity: futureCapacity,
      fillRate: futureCapacity === 0 ? 0 : Math.round((futureConfirmed / futureCapacity) * 100),
    },
    occurrences: views,
  }
}

/** Count of a user's active-managed communities, used by the organizer shell. */
export async function organizerWorkspaceCounts(
  db: Database,
  organizerId: string,
): Promise<{ events: number; communities: number; upcomingRegistrations: number }> {
  const [eventRows, communityRows, registrationRows] = await Promise.all([
    db
      .select({ count: sql<number>`count(*)`.mapWith(Number) })
      .from(events)
      .where(and(eq(events.organizerId, organizerId), sql`${events.deletedAt} is null`)),
    db
      .select({ count: sql<number>`count(distinct ${communityMemberships.communityId})`.mapWith(Number) })
      .from(communityMemberships)
      .where(
        and(
          eq(communityMemberships.userId, organizerId),
          eq(communityMemberships.role, 'manager'),
          eq(communityMemberships.status, 'active'),
        ),
      ),
    db
      .select({ count: sql<number>`count(*)`.mapWith(Number) })
      .from(eventRegistrations)
      .innerJoin(eventOccurrences, eq(eventOccurrences.id, eventRegistrations.occurrenceId))
      .innerJoin(events, eq(events.id, eventOccurrences.eventId))
      .where(
        and(
          eq(events.organizerId, organizerId),
          eq(eventRegistrations.status, 'confirmed'),
          eq(eventOccurrences.status, 'scheduled'),
          sql`${eventOccurrences.startsAt} > now()`,
        ),
      ),
  ])
  return {
    events: eventRows[0]?.count ?? 0,
    communities: communityRows[0]?.count ?? 0,
    upcomingRegistrations: registrationRows[0]?.count ?? 0,
  }
}
