/**
 * Read-side mapping for events: rows in, API shapes out.
 *
 * Two rules live here and nowhere else:
 *  - an event's online join URL is only present in a payload when the viewer is
 *    the organizer or holds a confirmed registration (DOMAIN-MODEL §3/§11);
 *  - "registered" is per occurrence and per viewer, never inferred from a count.
 */
import { and, eq, inArray, isNull, sql } from 'drizzle-orm'
import type { Database } from '../../utils/db'
import {
  categories,
  cities,
  communities,
  eventCategories,
  eventOccurrences,
  eventRegistrations,
  events,
  organizerProfiles,
  type EventFormat,
  type EventStatus,
  type OccurrenceStatus,
  type RegistrationStatus,
} from '../../../db/schema'
import type { CityView, EventDetail, EventSummary, OccurrenceView, OrganizerSummary } from './types'

export type EventRow = typeof events.$inferSelect
export type OccurrenceRow = typeof eventOccurrences.$inferSelect
export type RegistrationRow = typeof eventRegistrations.$inferSelect

export interface EventBundle {
  event: EventRow
  city: CityView | null
  categories: string[]
  organizer: OrganizerSummary
  community: { id: string; slug: string; name: string } | null
  occurrences: OccurrenceRow[]
  /** Occurrence ids with a confirmed registration for the viewer (if any). */
  viewerConfirmed: Map<string, string>
}

function cityView(row: { slug: string; nameFa: string; nameEn: string } | undefined): CityView | null {
  return row ? { slug: row.slug, nameFa: row.nameFa, nameEn: row.nameEn } : null
}

/** Load everything the API needs for a set of events without N+1 queries. */
export async function loadEventBundles(
  db: Database,
  eventIds: string[],
  viewerId?: string | null,
): Promise<Map<string, EventBundle>> {
  const result = new Map<string, EventBundle>()
  if (eventIds.length === 0) return result

  const rows = await db
    .select({
      event: events,
      citySlug: cities.slug,
      cityNameFa: cities.nameFa,
      cityNameEn: cities.nameEn,
      organizerSlug: organizerProfiles.pageSlug,
      organizerName: organizerProfiles.displayName,
      communitySlug: communities.slug,
      communityName: communities.name,
    })
    .from(events)
    .leftJoin(cities, eq(cities.id, events.cityId))
    .innerJoin(organizerProfiles, eq(organizerProfiles.userId, events.organizerId))
    .leftJoin(communities, eq(communities.id, events.communityId))
    .where(inArray(events.id, eventIds))

  const categoriesRows = await db
    .select({ eventId: eventCategories.eventId, slug: categories.slug, sortOrder: categories.sortOrder })
    .from(eventCategories)
    .innerJoin(categories, eq(categories.id, eventCategories.categoryId))
    .where(inArray(eventCategories.eventId, eventIds))
    .orderBy(categories.sortOrder)

  const occurrencesRows = await db
    .select()
    .from(eventOccurrences)
    .where(inArray(eventOccurrences.eventId, eventIds))
    .orderBy(eventOccurrences.startsAt)

  const registrationsRows = viewerId
    ? await db
        .select({ id: eventRegistrations.id, occurrenceId: eventRegistrations.occurrenceId })
        .from(eventRegistrations)
        .innerJoin(eventOccurrences, eq(eventOccurrences.id, eventRegistrations.occurrenceId))
        .where(
          and(
            eq(eventRegistrations.userId, viewerId),
            eq(eventRegistrations.status, 'confirmed'),
            inArray(eventOccurrences.eventId, eventIds),
          ),
        )
    : []

  const categoriesByEvent = new Map<string, string[]>()
  for (const row of categoriesRows) {
    const list = categoriesByEvent.get(row.eventId) ?? []
    list.push(row.slug)
    categoriesByEvent.set(row.eventId, list)
  }
  const occurrencesByEvent = new Map<string, OccurrenceRow[]>()
  for (const row of occurrencesRows) {
    const list = occurrencesByEvent.get(row.eventId) ?? []
    list.push(row)
    occurrencesByEvent.set(row.eventId, list)
  }
  const viewerConfirmed = new Map<string, string>()
  for (const row of registrationsRows) viewerConfirmed.set(row.occurrenceId, row.id)

  for (const row of rows) {
    result.set(row.event.id, {
      event: row.event,
      city: cityView(
        row.citySlug ? { slug: row.citySlug, nameFa: row.cityNameFa ?? '', nameEn: row.cityNameEn ?? '' } : undefined,
      ),
      categories: categoriesByEvent.get(row.event.id) ?? [],
      organizer: { slug: row.organizerSlug, displayName: row.organizerName },
      community:
        row.event.communityId && row.communitySlug
          ? { id: row.event.communityId, slug: row.communitySlug, name: row.communityName ?? '' }
          : null,
      occurrences: occurrencesByEvent.get(row.event.id) ?? [],
      viewerConfirmed,
    })
  }
  return result
}

/** Can this viewer see the join link for this occurrence? */
function maySeeJoinUrl(bundle: EventBundle, occurrenceId: string, viewerId?: string | null): boolean {
  if (!viewerId) return false
  if (bundle.event.organizerId === viewerId) return true
  return bundle.viewerConfirmed.has(occurrenceId)
}

export function toOccurrenceView(bundle: EventBundle, row: OccurrenceRow, viewerId?: string | null): OccurrenceView {
  const registrationId = bundle.viewerConfirmed.get(row.id) ?? null
  return {
    id: row.id,
    startsAt: row.startsAt.toISOString(),
    endsAt: row.endsAt.toISOString(),
    capacity: row.capacity,
    registeredCount: row.registeredCount,
    spotsLeft: Math.max(0, row.capacity - row.registeredCount),
    status: row.status as OccurrenceStatus,
    revision: row.revision,
    individuallyEdited: row.individuallyEdited,
    cancelledAt: row.cancelledAt?.toISOString() ?? null,
    cancellationReason: row.cancellationReason,
    joinUrl: maySeeJoinUrl(bundle, row.id, viewerId) ? bundle.event.onlineUrl : null,
    registeredByViewer: Boolean(registrationId),
    registrationId,
  }
}

function summaryText(description: string): string {
  const text = description.replace(/\s+/g, ' ').trim()
  return text.length > 180 ? `${text.slice(0, 177)}…` : text
}

export function toEventSummary(bundle: EventBundle, now: Date, viewerId?: string | null): EventSummary {
  const upcoming = bundle.occurrences.filter(
    (row) => row.status === 'scheduled' && row.startsAt.getTime() > now.getTime(),
  )
  const next = upcoming[0] ?? null
  return {
    id: bundle.event.id,
    slug: bundle.event.slug,
    title: bundle.event.title,
    summary: summaryText(bundle.event.description),
    format: bundle.event.format as EventFormat,
    city: bundle.city,
    categories: bundle.categories,
    organizer: bundle.organizer,
    community: bundle.community,
    timezone: bundle.event.timezone,
    contentLocale: bundle.event.contentLocale === 'en' ? 'en' : 'fa',
    nextOccurrence: next ? toOccurrenceView(bundle, next, viewerId) : null,
    upcomingOccurrences: upcoming.length,
    publishedAt: bundle.event.publishedAt?.toISOString() ?? null,
  }
}

export interface ViewerContext {
  userId: string | null
  isAdmin: boolean
}

export function toEventDetail(bundle: EventBundle, now: Date, viewer: ViewerContext): EventDetail {
  const summary = toEventSummary(bundle, now, viewer.userId)
  const isOrganizer = Boolean(viewer.userId && bundle.event.organizerId === viewer.userId)
  const upcoming = bundle.occurrences.filter(
    (row) => row.status === 'scheduled' && row.startsAt.getTime() > now.getTime(),
  )
  const next = upcoming[0] ?? null
  const nextView = next ? toOccurrenceView(bundle, next, viewer.userId) : null

  let canRegister = Boolean(viewer.userId) && bundle.event.publicationStatus === 'published' && Boolean(next)
  let reason: string | null = null
  if (!viewer.userId) reason = 'authentication_required'
  else if (bundle.event.publicationStatus !== 'published') reason = 'event_not_published'
  else if (!nextView) reason = 'no_upcoming_occurrence'
  else if (nextView.registeredByViewer) {
    canRegister = false
    reason = 'already_registered'
  } else if (nextView.spotsLeft <= 0) {
    canRegister = false
    reason = 'event_full'
  }
  if (isOrganizer) {
    canRegister = false
    reason = 'organizer'
  }

  return {
    ...summary,
    description: bundle.event.description,
    venueText: bundle.event.venueText,
    occurrences: bundle.occurrences.map((row) => toOccurrenceView(bundle, row, viewer.userId)),
    status: bundle.event.publicationStatus as EventStatus,
    viewer: {
      authenticated: Boolean(viewer.userId),
      registered: bundle.viewerConfirmed.size > 0,
      canRegister,
      reason,
    },
  }
}

/** A short public shape used inside notifications and audit metadata. */
export function eventIdentity(event: EventRow) {
  return { id: event.id, slug: event.slug, title: event.title, format: event.format as EventFormat }
}

/** Confirmed registrant ids for one occurrence, ordered for deterministic tests. */
export async function confirmedRegistrantIds(db: Database, occurrenceId: string): Promise<string[]> {
  const rows = await db
    .select({ userId: eventRegistrations.userId })
    .from(eventRegistrations)
    .where(
      and(
        eq(eventRegistrations.occurrenceId, occurrenceId),
        eq(eventRegistrations.status, 'confirmed' satisfies RegistrationStatus),
      ),
    )
    .orderBy(eventRegistrations.registeredAt, eventRegistrations.userId)
  return rows.map((row) => row.userId)
}

/** Used by cancellation to release capacity for one user. */
export const CONFIRMED: RegistrationStatus = 'confirmed'

/** SQL expression for "occurrence has not started yet" in a query. */
export function notStarted(now: Date) {
  return sql`${eventOccurrences.startsAt} > ${now}`
}

/** Occurrences that are still upcoming and not cancelled. */
export async function upcomingOccurrenceRows(db: Database, eventId: string, now: Date): Promise<OccurrenceRow[]> {
  return db
    .select()
    .from(eventOccurrences)
    .where(
      and(
        eq(eventOccurrences.eventId, eventId),
        eq(eventOccurrences.status, 'scheduled'),
        isNull(eventOccurrences.cancelledAt),
        sql`${eventOccurrences.startsAt} > ${now}`,
      ),
    )
    .orderBy(eventOccurrences.startsAt)
}

/** Defense in depth for counters: recompute from the registration rows. */
export async function reconcileOccurrenceCounts(db: Database, eventId: string): Promise<number> {
  const result = await db.execute(sql`
    update event_occurrences o
       set registered_count = coalesce((
             select count(*)::int from event_registrations r
              where r.occurrence_id = o.id and r.status = 'confirmed'
           ), 0)
     where o.event_id = ${eventId}
       and o.registered_count <> coalesce((
             select count(*)::int from event_registrations r
              where r.occurrence_id = o.id and r.status = 'confirmed'
           ), 0)
  `)
  return result.rowCount ?? 0
}
