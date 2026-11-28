/**
 * Cancel a user's future registrations when the account loses access (admin
 * suspension or self-service deletion).
 *
 * A soft-deleted account must not keep consuming capacity, and an organizer must
 * not discover an empty seat on the day of the event. The organisers receive the
 * same count-only notice in both paths; no attendee identity is included.
 */
import { and, eq, sql } from 'drizzle-orm'
import type { Database } from '../../utils/db'
import { eventOccurrences, eventRegistrations, events } from '../../../db/schema'
import { notify } from '../notifications'

export async function cancelFutureRegistrationsForAccount(
  db: Database,
  userId: string,
  now: Date = new Date(),
): Promise<number> {
  const registrations = await db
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
    await db
      .update(eventRegistrations)
      .set({ status: 'cancelled_by_event', cancelledAt: now, updatedAt: now })
      .where(eq(eventRegistrations.id, registration.id))
    await db
      .update(eventOccurrences)
      .set({
        registeredCount: sql`greatest(${eventOccurrences.registeredCount} - 1, 0)`,
        updatedAt: now,
      })
      .where(eq(eventOccurrences.id, registration.occurrenceId))
  }

  const notices = new Map<string, { userId: string; eventId: string; eventTitle: string; occurrenceId: string }>()
  for (const registration of registrations) {
    const organizerRows = await db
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
    db,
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

  return registrations.length
}
