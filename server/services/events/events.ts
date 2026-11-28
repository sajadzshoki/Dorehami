/**
 * Event lifecycle: create, edit, publish, review, cancel — organizer side.
 *
 * Authorization is per resource and server-side (ADR-0006): every function loads
 * the event first and compares `organizerId` with the acting user. Admins get
 * exactly one extra power, review/unpublish with an audit row; they cannot edit
 * content or register on someone's behalf.
 *
 * Material changes (ADR-0007 / DOMAIN-MODEL §10) are the delicate part:
 *  - title/description/categories are free;
 *  - format, city, venue and the online link change what a registrant was told,
 *    so confirmed registrants of upcoming occurrences are notified with old→new;
 *  - capacity can never drop below the confirmed count, and occurrence edits
 *    require the current `revision` (optimistic concurrency).
 */
import { and, asc, desc, eq, inArray, isNull, sql } from 'drizzle-orm'
import { asDatabase, type Database } from '../../utils/db'
import { isUniqueViolation } from '../../utils/db'
import {
  categories,
  cities,
  eventCategories,
  eventOccurrences,
  eventRegistrations,
  eventSeries,
  events,
  organizerProfiles,
  type RecurrenceRule,
} from '../../../db/schema'
import { apiError, validationFailed } from '../../utils/errors'
import { record } from '../audit'
import { notify } from '../notifications'
import { requireOrganizer } from '../organizer'
import { getBooleanSetting } from '../admin/settings'
import { resolveCategoryIds, resolveCityId } from '../catalog'
import { buildSearchText } from './search'
import { randomSlug, slugifyAscii } from './slug'
import { dateInZone, isValidTimeZone } from './time'
import { materializationHorizon, expandSeries, validateRule, type OccurrenceSlot } from './recurrence'
import {
  loadEventBundles,
  toEventDetail,
  toEventSummary,
  toOccurrenceView,
  type EventRow,
  type OccurrenceRow,
} from './views'
import type { EventDetail, EventInput, EventSummary, OrganizerEvent } from './types'

/* ------------------------------------------------------------------ helpers */

function assertOwner(event: EventRow, actorUserId: string): void {
  if (event.organizerId !== actorUserId) throw apiError(403, 'FORBIDDEN')
}

function parseInstant(value: string, field: string): Date {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) throw validationFailed({ [field]: 'invalid_datetime' })
  return date
}

function assertPublishableSchedule(event: EventRow, now: Date, occurrences: OccurrenceRow[]): void {
  const future = occurrences.some((row) => row.status === 'scheduled' && row.startsAt.getTime() > now.getTime())
  if (!future) throw apiError(409, 'INVALID_STATE_TRANSITION', { reason: 'no_upcoming_occurrence' })
  if (!isValidTimeZone(event.timezone)) throw validationFailed({ timezone: 'invalid_timezone' })
}

/** Validate the parts of an event that are not the schedule. */
async function assertEventShape(
  db: Database,
  input: Pick<EventInput, 'format' | 'city' | 'venueText' | 'onlineUrl' | 'categories'>,
  fieldPrefix = '',
): Promise<{ cityId: string | null; categoryIds: string[] }> {
  const prefix = (field: string) => (fieldPrefix ? `${fieldPrefix}.${field}` : field)
  const needsPlace = input.format === 'in_person' || input.format === 'hybrid'
  const needsOnline = input.format === 'online' || input.format === 'hybrid'

  let cityId: string | null = null
  if (input.city === undefined || input.city === null || input.city === '') {
    if (needsPlace) throw validationFailed({ [prefix('city')]: 'required' })
  } else {
    const resolved = await resolveCityId(db, input.city)
    if (!resolved) throw validationFailed({ [prefix('city')]: 'unknown_city' })
    cityId = resolved
  }

  const venue = input.venueText?.trim() ?? ''
  if (needsPlace && venue.length === 0) throw validationFailed({ [prefix('venueText')]: 'required' })
  if (venue.length > 300) throw validationFailed({ [prefix('venueText')]: 'too_long' })

  const onlineUrl = input.onlineUrl?.trim() ?? ''
  if (needsOnline) {
    if (!onlineUrl) throw validationFailed({ [prefix('onlineUrl')]: 'required' })
    let parsed: URL
    try {
      parsed = new URL(onlineUrl)
    } catch {
      throw validationFailed({ [prefix('onlineUrl')]: 'invalid_url' })
    }
    // A join link is sent to attendees and rendered as an anchor; plain HTTP
    // would leak the room URL to every network on the path.
    if (parsed.protocol !== 'https:') {
      throw validationFailed({ [prefix('onlineUrl')]: 'invalid_url' })
    }
  } else if (onlineUrl) {
    throw validationFailed({ [prefix('onlineUrl')]: 'not_allowed_for_format' })
  }

  if (input.categories.length === 0) throw validationFailed({ [prefix('categories')]: 'required' })
  if (input.categories.length > 3) throw validationFailed({ [prefix('categories')]: 'too_many' })
  const categoryIds = await resolveCategoryIds(db, input.categories)
  if (!categoryIds) throw validationFailed({ [prefix('categories')]: 'unknown_category' })

  return { cityId, categoryIds: [...categoryIds.values()] }
}

/** Insert occurrences for a fresh event (single or series). */
async function createSchedule(
  db: Database,
  event: EventRow,
  input: Pick<EventInput, 'startAt' | 'durationMinutes' | 'recurrence' | 'capacity'>,
  now: Date,
): Promise<void> {
  const startAt = parseInstant(input.startAt, 'startAt')
  if (startAt.getTime() <= now.getTime()) throw validationFailed({ startAt: 'must_be_future' })
  if (!Number.isInteger(input.durationMinutes) || input.durationMinutes < 15 || input.durationMinutes > 7 * 24 * 60) {
    throw validationFailed({ durationMinutes: 'invalid_duration' })
  }

  if (!input.recurrence) {
    await db.insert(eventOccurrences).values({
      eventId: event.id,
      startsAt: startAt,
      endsAt: new Date(startAt.getTime() + input.durationMinutes * 60_000),
      capacity: input.capacity,
      createdAt: now,
      updatedAt: now,
    })
    return
  }

  const anchorDate = dateInZone(startAt, event.timezone)
  const ruleError = validateRule(input.recurrence, anchorDate)
  if (ruleError) throw validationFailed({ recurrence: ruleError })

  const horizon = materializationHorizon(now)
  const seriesRows = await db
    .insert(eventSeries)
    .values({
      eventId: event.id,
      rule: input.recurrence,
      anchorAt: startAt,
      durationMinutes: input.durationMinutes,
      timezone: event.timezone,
      materializedUntil: horizon,
      createdAt: now,
      updatedAt: now,
    })
    .returning({ id: eventSeries.id })
  const seriesId = seriesRows[0]?.id
  if (!seriesId) throw new Error('series insert returned no row')

  const slots = expandSeries(
    { rule: input.recurrence, anchorAt: startAt, timezone: event.timezone, durationMinutes: input.durationMinutes },
    horizon,
  )
  if (slots.length === 0) throw validationFailed({ recurrence: 'no_occurrences' })

  await db.insert(eventOccurrences).values(
    slots.map((slot) => ({
      eventId: event.id,
      seriesId,
      startsAt: slot.startsAt,
      endsAt: slot.endsAt,
      capacity: input.capacity,
      createdAt: now,
      updatedAt: now,
    })),
  )
}

function materialChanges(
  event: EventRow,
  input: EventContentPatch,
  cityId: string | null | undefined,
): { field: string; from: string | null; to: string | null }[] {
  const changes: { field: string; from: string | null; to: string | null }[] = []
  if (input.format !== undefined && input.format !== event.format) {
    changes.push({ field: 'format', from: event.format, to: input.format })
  }
  if (cityId !== undefined && cityId !== event.cityId) {
    changes.push({ field: 'cityId', from: event.cityId, to: cityId })
  }
  if (input.venueText !== undefined && (input.venueText ?? null) !== event.venueText) {
    changes.push({ field: 'venueText', from: event.venueText, to: input.venueText ?? null })
  }
  if (input.onlineUrl !== undefined && (input.onlineUrl ?? null) !== event.onlineUrl) {
    // The value itself is not copied into the notification: a confirmed
    // registrant can see it on the page, and a notification payload is a second
    // copy of a private join link.
    changes.push({ field: 'onlineUrl', from: null, to: null })
  }
  return changes
}

async function notifyEventChanges(
  db: Database,
  event: EventRow,
  changes: { field: string; from: string | null; to: string | null }[],
  now: Date,
): Promise<void> {
  if (changes.length === 0) return
  const recipients = await db
    .selectDistinct({ userId: eventRegistrations.userId })
    .from(eventRegistrations)
    .innerJoin(eventOccurrences, eq(eventOccurrences.id, eventRegistrations.occurrenceId))
    .where(
      and(
        eq(eventOccurrences.eventId, event.id),
        eq(eventRegistrations.status, 'confirmed'),
        eq(eventOccurrences.status, 'scheduled'),
        sql`${eventOccurrences.startsAt} > ${now}`,
      ),
    )
  await notify(
    db,
    recipients.map((row) => ({
      userId: row.userId,
      type: 'event.material_change' as const,
      payload: {
        eventId: event.id,
        eventTitle: event.title,
        occurredAt: now.toISOString(),
        changes: changes.map((change) => ({
          field: change.field,
          from: change.from,
          to: change.to,
          ...(change.field === 'onlineUrl' ? { changed: true } : {}),
        })),
      },
      linkPath: `/events/${event.slug}`,
    })),
  )
}

/* ------------------------------------------------------------------ create */

export async function createEvent(
  db: Database,
  actorUserId: string,
  input: EventInput,
  now: Date = new Date(),
): Promise<OrganizerEvent> {
  const organizer = await requireOrganizer(db, actorUserId)
  if (!isValidTimeZone(input.timezone)) throw validationFailed({ timezone: 'invalid_timezone' })
  if (!Number.isInteger(input.capacity) || input.capacity < 1 || input.capacity > 10_000) {
    throw validationFailed({ capacity: 'invalid_capacity' })
  }
  const { cityId, categoryIds } = await assertEventShape(db, input)

  const title = input.title.trim()
  if (title.length < 3 || title.length > 140) throw validationFailed({ title: 'invalid_title' })
  const description = input.description.trim()
  if (description.length < 10 || description.length > 5000) {
    throw validationFailed({ description: 'invalid_description' })
  }

  let slug = input.slug ? slugifyAscii(input.slug) : randomSlug(title)
  if (input.slug) {
    if (!/^[a-z0-9](?:[a-z0-9-]{1,78}[a-z0-9])$/.test(input.slug)) throw validationFailed({ slug: 'invalid_slug' })
    slug = input.slug
  }

  let created: EventRow | undefined
  for (let attempt = 0; attempt < 3 && !created; attempt += 1) {
    try {
      const rows = await db
        .insert(events)
        .values({
          organizerId: actorUserId,
          title,
          description,
          format: input.format,
          cityId,
          venueText: input.venueText?.trim() || null,
          onlineUrl: input.onlineUrl?.trim() || null,
          capacityDefault: input.capacity,
          publicationStatus: 'draft',
          contentLocale: input.contentLocale,
          slug,
          timezone: input.timezone,
          searchText: buildSearchText(title, description),
          createdAt: now,
          updatedAt: now,
        })
        .returning()
      created = rows[0]
    } catch (error) {
      if (!isUniqueViolation(error, 'events_slug_unique')) throw error
      if (input.slug) throw validationFailed({ slug: 'slug_taken' })
      slug = randomSlug(title)
    }
  }
  if (!created) throw apiError(409, 'INVALID_STATE_TRANSITION', { reason: 'slug_unavailable' })

  await db
    .insert(eventCategories)
    .values(categoryIds.map((categoryId) => ({ eventId: created.id, categoryId })))
    .onConflictDoNothing()

  await createSchedule(db, created, input, now)

  await record(db, {
    actorUserId,
    action: 'event.created',
    targetType: 'event',
    targetId: created.id,
    metadata: { format: created.format, recurring: Boolean(input.recurrence), organizerTrust: organizer.trustLevel },
  })

  return getOrganizerEvent(db, actorUserId, created.id)
}

/* ------------------------------------------------------------------ update */

export interface EventContentPatch {
  title?: string | undefined
  description?: string | undefined
  format?: EventInput['format'] | undefined
  city?: string | null | undefined
  venueText?: string | null | undefined
  onlineUrl?: string | null | undefined
  capacityDefault?: number | undefined
  categories?: string[] | undefined
}

export async function updateEvent(
  db: Database,
  actorUserId: string,
  eventId: string,
  patch: EventContentPatch,
  now: Date = new Date(),
): Promise<OrganizerEvent> {
  const event = await loadEventRow(db, eventId)
  assertOwner(event, actorUserId)

  const currentCity = event.cityId
    ? ((await db.select({ slug: cities.slug }).from(cities).where(eq(cities.id, event.cityId)).limit(1))[0]?.slug ??
      null)
    : null
  const currentCategories = await categorySlugs(db, eventId)

  // Validate the *merged* shape: a format change can make a city or an online
  // link required even though the request did not repeat those fields.
  const merged = {
    format: patch.format ?? (event.format as EventInput['format']),
    city: patch.city !== undefined ? patch.city : currentCity,
    venueText: patch.venueText !== undefined ? patch.venueText : event.venueText,
    onlineUrl: patch.onlineUrl !== undefined ? patch.onlineUrl : event.onlineUrl,
    categories: patch.categories ?? currentCategories,
  }
  const shape = await assertEventShape(db, merged)

  const title = patch.title?.trim() ?? event.title
  if (title.length < 3 || title.length > 140) throw validationFailed({ title: 'invalid_title' })
  const description = patch.description?.trim() ?? event.description
  if (description.length < 10 || description.length > 5000) {
    throw validationFailed({ description: 'invalid_description' })
  }
  const capacityDefault = patch.capacityDefault ?? event.capacityDefault
  if (!Number.isInteger(capacityDefault) || capacityDefault < 1 || capacityDefault > 10_000) {
    throw validationFailed({ capacityDefault: 'invalid_capacity' })
  }

  const changes = materialChanges(event, patch, shape.cityId)

  await db
    .update(events)
    .set({
      title,
      description,
      format: merged.format,
      cityId: shape.cityId,
      venueText: merged.venueText?.trim() || null,
      onlineUrl: merged.onlineUrl?.trim() || null,
      capacityDefault,
      searchText: buildSearchText(title, description),
      updatedAt: now,
    })
    .where(eq(events.id, eventId))

  if (patch.categories) {
    await db.transaction(async (tx) => {
      await tx.delete(eventCategories).where(eq(eventCategories.eventId, eventId))
      await tx
        .insert(eventCategories)
        .values(shape.categoryIds.map((categoryId) => ({ eventId, categoryId })))
        .onConflictDoNothing()
    })
  }

  await notifyEventChanges(db, { ...event, title, description }, changes, now)

  await record(db, {
    actorUserId,
    action: 'event.updated',
    targetType: 'event',
    targetId: eventId,
    metadata: { materialChanges: changes.map((change) => change.field).join(',') || null },
  })

  return getOrganizerEvent(db, actorUserId, eventId)
}

async function categorySlugs(db: Database, eventId: string): Promise<string[]> {
  const rows = await db
    .select({ slug: categories.slug })
    .from(eventCategories)
    .innerJoin(categories, eq(categories.id, eventCategories.categoryId))
    .where(eq(eventCategories.eventId, eventId))
  return rows.map((row) => row.slug)
}

/* --------------------------------------------------------------- publishing */

export async function publishEvent(
  db: Database,
  actorUserId: string,
  eventId: string,
  now: Date = new Date(),
): Promise<OrganizerEvent> {
  return db.transaction(async (tx) => {
    const event = await loadEventRow(asDatabase(tx), eventId)
    assertOwner(event, actorUserId)
    const organizer = await requireOrganizer(asDatabase(tx), actorUserId)
    if (!['draft', 'pending_review', 'rejected', 'unpublished'].includes(event.publicationStatus)) {
      throw apiError(409, 'INVALID_STATE_TRANSITION', { reason: 'already_published' })
    }
    const occurrences = await asDatabase(tx)
      .select()
      .from(eventOccurrences)
      .where(eq(eventOccurrences.eventId, eventId))
    assertPublishableSchedule(event, now, occurrences)

    // Trust gates review, not creation (DOMAIN-MODEL §2). A `new` organizer's
    // event waits for an admin; an `established` one publishes directly unless
    // the platform-wide review setting is on.
    const forceReview = await getBooleanSetting(asDatabase(tx), 'review.events_require_review')
    const status = organizer.trustLevel === 'established' && !forceReview ? 'published' : 'pending_review'
    await asDatabase(tx)
      .update(events)
      .set({
        publicationStatus: status,
        publishedAt: status === 'published' ? now : null,
        updatedAt: now,
      })
      .where(eq(events.id, eventId))

    await record(asDatabase(tx), {
      actorUserId,
      action: status === 'published' ? 'event.published' : 'event.submitted_for_review',
      targetType: 'event',
      targetId: eventId,
      metadata: { trustLevel: organizer.trustLevel },
    })
    return getOrganizerEvent(asDatabase(tx), actorUserId, eventId)
  })
}

/** Admin moderation of the publication state machine (no content powers). */
export async function reviewEvent(
  db: Database,
  adminUserId: string,
  eventId: string,
  decision: 'approve' | 'reject',
  reason: string | null,
  now: Date = new Date(),
): Promise<OrganizerEvent> {
  return db.transaction(async (tx) => {
    const event = await loadEventRow(asDatabase(tx), eventId)
    if (event.publicationStatus !== 'pending_review') {
      throw apiError(409, 'INVALID_STATE_TRANSITION', { reason: 'not_pending_review' })
    }
    const status = decision === 'approve' ? 'published' : 'rejected'
    await asDatabase(tx)
      .update(events)
      .set({
        publicationStatus: status,
        publishedAt: decision === 'approve' ? now : null,
        updatedAt: now,
      })
      .where(eq(events.id, eventId))

    await notify(asDatabase(tx), [
      {
        userId: event.organizerId,
        type: 'event.material_change',
        payload: {
          eventId,
          eventTitle: event.title,
          review: decision,
          reason: decision === 'reject' ? reason : null,
        },
        linkPath: `/events/${event.slug}`,
      },
    ])
    await record(asDatabase(tx), {
      actorUserId: adminUserId,
      action: decision === 'approve' ? 'event.approved' : 'event.rejected',
      targetType: 'event',
      targetId: eventId,
      metadata: { hasExplanation: Boolean(reason) },
    })
    return getOrganizerEvent(asDatabase(tx), event.organizerId, eventId)
  })
}

/* --------------------------------------------------------------- cancelling */

interface CancelResult {
  cancelledOccurrences: number
  notifiedUsers: number
}

async function cancelOccurrenceRows(
  db: Database,
  event: EventRow,
  reason: string | null,
  now: Date,
  onlyOccurrenceId?: string,
): Promise<CancelResult> {
  const predicates = [
    eq(eventOccurrences.eventId, event.id),
    eq(eventOccurrences.status, 'scheduled'),
    sql`${eventOccurrences.startsAt} > ${now}`,
  ]
  if (onlyOccurrenceId) predicates.push(eq(eventOccurrences.id, onlyOccurrenceId))
  const rows = await db
    .select()
    .from(eventOccurrences)
    .where(and(...predicates))
    .for('update')

  let notifiedUsers = 0
  for (const occurrence of rows) {
    const registrants = await db
      .select({ id: eventRegistrations.id, userId: eventRegistrations.userId })
      .from(eventRegistrations)
      .where(and(eq(eventRegistrations.occurrenceId, occurrence.id), eq(eventRegistrations.status, 'confirmed')))
      .for('update')

    await db
      .update(eventRegistrations)
      .set({ status: 'cancelled_by_event', cancelledAt: now, updatedAt: now })
      .where(and(eq(eventRegistrations.occurrenceId, occurrence.id), eq(eventRegistrations.status, 'confirmed')))

    await db
      .update(eventOccurrences)
      .set({
        status: 'cancelled',
        registeredCount: 0,
        cancelledAt: now,
        cancellationReason: reason,
        updatedAt: now,
      })
      .where(eq(eventOccurrences.id, occurrence.id))

    await notify(
      db,
      registrants.map((registration) => ({
        userId: registration.userId,
        type: onlyOccurrenceId ? ('occurrence.cancelled' as const) : ('event.cancelled' as const),
        payload: {
          eventId: event.id,
          eventTitle: event.title,
          occurrenceId: occurrence.id,
          startsAt: occurrence.startsAt.toISOString(),
          reason,
        },
        linkPath: `/events/${event.slug}`,
      })),
    )
    notifiedUsers += registrants.length
  }

  return { cancelledOccurrences: rows.length, notifiedUsers }
}

export async function cancelEvent(
  db: Database,
  actorUserId: string,
  eventId: string,
  reason: string | null,
  now: Date = new Date(),
): Promise<{ event: OrganizerEvent; cancelledOccurrences: number; notifiedUsers: number }> {
  return db.transaction(async (tx) => {
    const event = await loadEventRow(asDatabase(tx), eventId)
    assertOwner(event, actorUserId)
    if (event.publicationStatus === 'cancelled') {
      throw apiError(409, 'INVALID_STATE_TRANSITION', { reason: 'already_cancelled' })
    }
    const result = await cancelOccurrenceRows(asDatabase(tx), event, reason, now)
    await asDatabase(tx)
      .update(events)
      .set({ publicationStatus: 'cancelled', updatedAt: now })
      .where(eq(events.id, eventId))
    await record(asDatabase(tx), {
      actorUserId,
      action: 'event.cancelled',
      targetType: 'event',
      targetId: eventId,
      metadata: { occurrences: result.cancelledOccurrences, notified: result.notifiedUsers },
    })
    return { event: await getOrganizerEvent(asDatabase(tx), actorUserId, eventId), ...result }
  })
}

export async function cancelOccurrence(
  db: Database,
  actorUserId: string,
  eventId: string,
  occurrenceId: string,
  reason: string | null,
  now: Date = new Date(),
): Promise<{ event: OrganizerEvent; cancelledOccurrences: number; notifiedUsers: number }> {
  return db.transaction(async (tx) => {
    const event = await loadEventRow(asDatabase(tx), eventId)
    assertOwner(event, actorUserId)
    const occurrence = await loadOccurrenceRow(asDatabase(tx), eventId, occurrenceId)
    if (occurrence.status === 'cancelled') {
      throw apiError(409, 'INVALID_STATE_TRANSITION', { reason: 'already_cancelled' })
    }
    if (occurrence.startsAt.getTime() <= now.getTime()) {
      throw apiError(409, 'INVALID_STATE_TRANSITION', { reason: 'already_started' })
    }
    const result = await cancelOccurrenceRows(asDatabase(tx), event, reason, now, occurrenceId)
    await record(asDatabase(tx), {
      actorUserId,
      action: 'occurrence.cancelled',
      targetType: 'occurrence',
      targetId: occurrenceId,
      metadata: { notified: result.notifiedUsers },
    })
    return { event: await getOrganizerEvent(asDatabase(tx), actorUserId, eventId), ...result }
  })
}

/* ----------------------------------------------------------------- schedule */

export interface OccurrencePatch {
  startsAt?: string | undefined
  endsAt?: string | undefined
  capacity?: number | undefined
  revision: number
}

export async function updateOccurrence(
  db: Database,
  actorUserId: string,
  eventId: string,
  occurrenceId: string,
  patch: OccurrencePatch,
  now: Date = new Date(),
): Promise<OrganizerEvent> {
  return db.transaction(async (tx) => {
    const event = await loadEventRow(asDatabase(tx), eventId)
    assertOwner(event, actorUserId)
    const occurrence = await loadOccurrenceRow(asDatabase(tx), eventId, occurrenceId)
    if (occurrence.status === 'cancelled') {
      throw apiError(409, 'INVALID_STATE_TRANSITION', { reason: 'occurrence_cancelled' })
    }
    if (occurrence.startsAt.getTime() <= now.getTime()) {
      throw apiError(409, 'INVALID_STATE_TRANSITION', { reason: 'already_started' })
    }

    const startsAt = patch.startsAt ? parseInstant(patch.startsAt, 'startsAt') : occurrence.startsAt
    // Moving a session keeps its duration unless the caller sent a new end:
    // requiring both values would make the common edit a two-field dance and
    // would reject a move that only changes the start.
    const endsAt = patch.endsAt
      ? parseInstant(patch.endsAt, 'endsAt')
      : patch.startsAt
        ? new Date(startsAt.getTime() + (occurrence.endsAt.getTime() - occurrence.startsAt.getTime()))
        : occurrence.endsAt
    const capacity = patch.capacity ?? occurrence.capacity

    if (startsAt.getTime() <= now.getTime()) throw validationFailed({ startsAt: 'must_be_future' })
    if (endsAt.getTime() <= startsAt.getTime()) throw validationFailed({ endsAt: 'after_start' })
    if (!Number.isInteger(capacity) || capacity < 1) throw validationFailed({ capacity: 'invalid_capacity' })
    if (capacity < occurrence.registeredCount) {
      throw apiError(409, 'CAPACITY_BELOW_REGISTRATIONS', { minCapacity: occurrence.registeredCount })
    }

    const changes = {
      startsAt:
        startsAt.getTime() !== occurrence.startsAt.getTime()
          ? { from: occurrence.startsAt.toISOString(), to: startsAt.toISOString() }
          : null,
      endsAt:
        endsAt.getTime() !== occurrence.endsAt.getTime()
          ? { from: occurrence.endsAt.toISOString(), to: endsAt.toISOString() }
          : null,
      capacity: capacity !== occurrence.capacity ? { from: occurrence.capacity, to: capacity } : null,
    }
    const material = Boolean(changes.startsAt || changes.endsAt || changes.capacity)

    try {
      const updated = await asDatabase(tx)
        .update(eventOccurrences)
        .set({
          startsAt,
          endsAt,
          capacity,
          revision: occurrence.revision + 1,
          individuallyEdited: true,
          updatedAt: now,
        })
        .where(and(eq(eventOccurrences.id, occurrenceId), eq(eventOccurrences.revision, patch.revision)))
        .returning({ id: eventOccurrences.id })
      if (updated.length === 0) throw apiError(409, 'REVISION_CONFLICT')
    } catch (error) {
      if (isUniqueViolation(error, 'event_occurrences_event_start_unique')) {
        throw apiError(409, 'INVALID_STATE_TRANSITION', { reason: 'duplicate_start' })
      }
      throw error
    }

    if (material) {
      const registrants = await confirmedRegistrantIdsSafe(asDatabase(tx), occurrenceId)
      await notify(
        asDatabase(tx),
        registrants.map((userId) => ({
          userId,
          type: 'event.material_change' as const,
          payload: {
            eventId,
            eventTitle: event.title,
            occurrenceId,
            occurredAt: now.toISOString(),
            changes: Object.fromEntries(Object.entries(changes).filter(([, value]) => value !== null)),
          },
          linkPath: `/events/${event.slug}`,
        })),
      )
    }

    await record(asDatabase(tx), {
      actorUserId,
      action: 'occurrence.updated',
      targetType: 'occurrence',
      targetId: occurrenceId,
      metadata: material ? { material: true } : { material: false },
    })

    return getOrganizerEvent(asDatabase(tx), actorUserId, eventId)
  })
}

async function confirmedRegistrantIdsSafe(db: Database, occurrenceId: string): Promise<string[]> {
  const rows = await db
    .select({ userId: eventRegistrations.userId })
    .from(eventRegistrations)
    .where(and(eq(eventRegistrations.occurrenceId, occurrenceId), eq(eventRegistrations.status, 'confirmed')))
  return rows.map((row) => row.userId)
}

export async function addOccurrence(
  db: Database,
  actorUserId: string,
  eventId: string,
  input: { startsAt: string; endsAt: string; capacity?: number },
  now: Date = new Date(),
): Promise<OrganizerEvent> {
  const event = await loadEventRow(db, eventId)
  assertOwner(event, actorUserId)
  const startsAt = parseInstant(input.startsAt, 'startsAt')
  const endsAt = parseInstant(input.endsAt, 'endsAt')
  if (startsAt.getTime() <= now.getTime()) throw validationFailed({ startsAt: 'must_be_future' })
  if (endsAt.getTime() <= startsAt.getTime()) throw validationFailed({ endsAt: 'after_start' })
  const capacity = input.capacity ?? event.capacityDefault
  if (!Number.isInteger(capacity) || capacity < 1 || capacity > 10_000) {
    throw validationFailed({ capacity: 'invalid_capacity' })
  }
  try {
    await db.insert(eventOccurrences).values({
      eventId,
      seriesId: null,
      startsAt,
      endsAt,
      capacity,
      createdAt: now,
      updatedAt: now,
    })
  } catch (error) {
    if (isUniqueViolation(error, 'event_occurrences_event_start_unique')) {
      throw apiError(409, 'INVALID_STATE_TRANSITION', { reason: 'duplicate_start' })
    }
    throw error
  }
  await record(db, {
    actorUserId,
    action: 'occurrence.created',
    targetType: 'occurrence',
    targetId: eventId,
    metadata: { capacity },
  })
  return getOrganizerEvent(db, actorUserId, eventId)
}

/* ------------------------------------------------------------- series rule */

export interface SeriesPatch {
  rule: RecurrenceRule
  durationMinutes?: number | undefined
}

/**
 * Regenerate a series (ADR-0007).
 *
 * Pinned occurrences are never moved or deleted: a scheduled occurrence that is
 * individually edited, or that has *any* registration row, survives the rule
 * change untouched. Everything else in the future is replaced by the new rule.
 * Past occurrences are history and are never rewritten.
 */
export async function updateSeries(
  db: Database,
  actorUserId: string,
  eventId: string,
  patch: SeriesPatch,
  now: Date = new Date(),
): Promise<OrganizerEvent> {
  return db.transaction(async (tx) => {
    const event = await loadEventRow(asDatabase(tx), eventId)
    assertOwner(event, actorUserId)
    const seriesRows = await asDatabase(tx).select().from(eventSeries).where(eq(eventSeries.eventId, eventId)).limit(1)
    const series = seriesRows[0]
    if (!series) throw apiError(404, 'NOT_FOUND', { reason: 'not_recurring' })

    const durationMinutes = patch.durationMinutes ?? series.durationMinutes
    if (!Number.isInteger(durationMinutes) || durationMinutes < 15 || durationMinutes > 7 * 24 * 60) {
      throw validationFailed({ durationMinutes: 'invalid_duration' })
    }
    const anchorDate = dateInZone(series.anchorAt, event.timezone)
    const ruleError = validateRule(patch.rule, anchorDate)
    if (ruleError) throw validationFailed({ recurrence: ruleError })

    const horizon = materializationHorizon(now)
    const slots = expandSeries(
      { rule: patch.rule, anchorAt: series.anchorAt, timezone: event.timezone, durationMinutes },
      horizon,
    )
    if (slots.length === 0) throw validationFailed({ recurrence: 'no_occurrences' })

    const existing = await asDatabase(tx)
      .select()
      .from(eventOccurrences)
      .where(
        and(
          eq(eventOccurrences.eventId, eventId),
          eq(eventOccurrences.seriesId, series.id),
          sql`${eventOccurrences.startsAt} > ${now}`,
        ),
      )
      .for('update')

    const registered = await asDatabase(tx)
      .select({ occurrenceId: eventRegistrations.occurrenceId })
      .from(eventRegistrations)
      .innerJoin(eventOccurrences, eq(eventOccurrences.id, eventRegistrations.occurrenceId))
      .where(eq(eventOccurrences.seriesId, series.id))
    const hasAnyRegistration = new Set(registered.map((row) => row.occurrenceId))

    const pinned = (row: OccurrenceRow) =>
      row.individuallyEdited || row.registeredCount > 0 || hasAnyRegistration.has(row.id)

    const slotByKey = new Map(slots.map((slot) => [slot.startsAt.toISOString(), slot]))
    const keptKeys = new Set<string>()
    const toInsert: OccurrenceSlot[] = []

    for (const row of existing) {
      const key = row.startsAt.toISOString()
      if (pinned(row)) {
        keptKeys.add(key)
        continue
      }
      const slot = slotByKey.get(key)
      if (slot) {
        keptKeys.add(key)
        if (slot.endsAt.getTime() !== row.endsAt.getTime()) {
          await asDatabase(tx)
            .update(eventOccurrences)
            .set({ endsAt: slot.endsAt, updatedAt: now })
            .where(eq(eventOccurrences.id, row.id))
        }
      } else {
        await asDatabase(tx).delete(eventOccurrences).where(eq(eventOccurrences.id, row.id))
      }
    }
    for (const slot of slots) {
      if (!keptKeys.has(slot.startsAt.toISOString())) toInsert.push(slot)
    }
    if (toInsert.length > 0) {
      await asDatabase(tx)
        .insert(eventOccurrences)
        .values(
          toInsert.map((slot) => ({
            eventId,
            seriesId: series.id,
            startsAt: slot.startsAt,
            endsAt: slot.endsAt,
            capacity: event.capacityDefault,
            createdAt: now,
            updatedAt: now,
          })),
        )
    }

    await asDatabase(tx)
      .update(eventSeries)
      .set({ rule: patch.rule, durationMinutes, materializedUntil: horizon, updatedAt: now })
      .where(eq(eventSeries.id, series.id))

    await record(asDatabase(tx), {
      actorUserId,
      action: 'series.updated',
      targetType: 'event',
      targetId: eventId,
      metadata: { created: toInsert.length, kept: keptKeys.size, frequency: patch.rule.frequency },
    })

    return getOrganizerEvent(asDatabase(tx), actorUserId, eventId)
  })
}

/* -------------------------------------------------------------------- reads */

export async function loadEventRow(db: Database, eventId: string): Promise<EventRow> {
  const rows = await db.select().from(events).where(eq(events.id, eventId)).limit(1)
  const row = rows[0]
  if (!row) throw apiError(404, 'NOT_FOUND')
  return row
}

export async function loadOccurrenceRow(db: Database, eventId: string, occurrenceId: string): Promise<OccurrenceRow> {
  const rows = await db
    .select()
    .from(eventOccurrences)
    .where(and(eq(eventOccurrences.id, occurrenceId), eq(eventOccurrences.eventId, eventId)))
    .limit(1)
  const row = rows[0]
  if (!row) throw apiError(404, 'NOT_FOUND')
  return row
}

export async function getOrganizerEvent(
  db: Database,
  actorUserId: string,
  eventId: string,
  now: Date = new Date(),
): Promise<OrganizerEvent> {
  const event = await loadEventRow(db, eventId)
  if (event.organizerId !== actorUserId) throw apiError(403, 'FORBIDDEN')
  const bundles = await loadEventBundles(db, [eventId], actorUserId)
  const bundle = bundles.get(eventId)
  if (!bundle) throw apiError(404, 'NOT_FOUND')
  const detail = toEventDetail(bundle, now, { userId: actorUserId, isAdmin: false })

  const seriesRows = await db.select().from(eventSeries).where(eq(eventSeries.eventId, eventId)).limit(1)
  const series = seriesRows[0]
  return {
    ...detail,
    capacityDefault: event.capacityDefault,
    series: series
      ? {
          rule: series.rule,
          anchorAt: series.anchorAt.toISOString(),
          durationMinutes: series.durationMinutes,
          materializedUntil: series.materializedUntil.toISOString(),
        }
      : null,
  }
}

export async function listOrganizerEvents(
  db: Database,
  actorUserId: string,
  now: Date = new Date(),
): Promise<OrganizerEvent[]> {
  const rows = await db
    .select({ id: events.id })
    .from(events)
    .where(and(eq(events.organizerId, actorUserId), isNull(events.deletedAt)))
    .orderBy(desc(events.updatedAt))
  const bundles = await loadEventBundles(
    db,
    rows.map((row) => row.id),
    actorUserId,
  )
  const seriesRows = await db
    .select()
    .from(eventSeries)
    .where(
      inArray(
        eventSeries.eventId,
        rows.map((row) => row.id),
      ),
    )
  const seriesByEvent = new Map(seriesRows.map((row) => [row.eventId, row]))

  return rows.flatMap((row) => {
    const bundle = bundles.get(row.id)
    if (!bundle) return []
    const detail = toEventDetail(bundle, now, { userId: actorUserId, isAdmin: false })
    const series = seriesByEvent.get(row.id)
    return [
      {
        ...detail,
        capacityDefault: bundle.event.capacityDefault,
        series: series
          ? {
              rule: series.rule,
              anchorAt: series.anchorAt.toISOString(),
              durationMinutes: series.durationMinutes,
              materializedUntil: series.materializedUntil.toISOString(),
            }
          : null,
      },
    ]
  })
}

/** Occurrences for the calendar page, grouped by day in the event's timezone. */
export async function listPublicOccurrences(
  db: Database,
  range: { from: Date; to: Date },
  filters: { categorySlug?: string; citySlug?: string; format?: string } = {},
): Promise<{ event: EventSummary; occurrence: ReturnType<typeof toOccurrenceView>; date: string }[]> {
  const rows = await db
    .select({ occurrence: eventOccurrences, eventId: events.id })
    .from(eventOccurrences)
    .innerJoin(events, eq(events.id, eventOccurrences.eventId))
    .leftJoin(organizerProfiles, eq(organizerProfiles.userId, events.organizerId))
    .where(
      and(
        eq(events.publicationStatus, 'published'),
        isNull(events.deletedAt),
        eq(eventOccurrences.status, 'scheduled'),
        sql`${eventOccurrences.startsAt} >= ${range.from}`,
        sql`${eventOccurrences.startsAt} <= ${range.to}`,
      ),
    )
    .orderBy(asc(eventOccurrences.startsAt))
    .limit(500)

  const eventIds = [...new Set(rows.map((row) => row.eventId))]
  const bundles = await loadEventBundles(db, eventIds)
  return rows.flatMap((row) => {
    const bundle = bundles.get(row.eventId)
    if (!bundle) return []
    if (filters.categorySlug && !bundle.categories.includes(filters.categorySlug)) return []
    if (filters.citySlug && bundle.city?.slug !== filters.citySlug) return []
    if (filters.format && bundle.event.format !== filters.format) return []
    return [
      {
        event: toEventSummary(bundle, new Date()),
        occurrence: toOccurrenceView(bundle, row.occurrence),
        date: dateInZone(row.occurrence.startsAt, bundle.event.timezone),
      },
    ]
  })
}

export type { EventDetail, EventSummary }

/* --------------------------------------------------------- admin moderation */

/** Remove a published event from discovery without touching registrations. */
export async function adminUnpublishEvent(
  db: Database,
  adminUserId: string,
  eventId: string,
  reason: string | null,
  now: Date = new Date(),
): Promise<OrganizerEvent> {
  return db.transaction(async (tx) => {
    const event = await loadEventRow(asDatabase(tx), eventId)
    if (event.publicationStatus !== 'published') {
      throw apiError(409, 'INVALID_STATE_TRANSITION', { reason: 'not_published' })
    }
    await asDatabase(tx)
      .update(events)
      .set({ publicationStatus: 'unpublished', publishedAt: null, updatedAt: now })
      .where(eq(events.id, eventId))
    await record(asDatabase(tx), {
      actorUserId: adminUserId,
      action: 'admin.event_unpublished',
      targetType: 'event',
      targetId: eventId,
      metadata: { hasExplanation: Boolean(reason) },
    })
    await notify(asDatabase(tx), [
      {
        userId: event.organizerId,
        type: 'event.unpublished',
        payload: { eventId, eventTitle: event.title },
        linkPath: `/organizer/events/${eventId}`,
      },
    ])
    return getOrganizerEvent(asDatabase(tx), event.organizerId, eventId)
  })
}

/** Admin cancellation: same notification semantics as the owner path, audited. */
export async function adminCancelEvent(
  db: Database,
  adminUserId: string,
  eventId: string,
  reason: string | null,
  now: Date = new Date(),
): Promise<{ event: OrganizerEvent; cancelledOccurrences: number; notifiedUsers: number }> {
  return db.transaction(async (tx) => {
    const event = await loadEventRow(asDatabase(tx), eventId)
    if (event.publicationStatus === 'cancelled') {
      throw apiError(409, 'INVALID_STATE_TRANSITION', { reason: 'already_cancelled' })
    }
    const result = await cancelOccurrenceRows(asDatabase(tx), event, reason, now)
    await asDatabase(tx)
      .update(events)
      .set({ publicationStatus: 'cancelled', updatedAt: now })
      .where(eq(events.id, eventId))
    await notify(asDatabase(tx), [
      {
        userId: event.organizerId,
        type: 'event.cancelled',
        payload: { eventId, eventTitle: event.title },
        linkPath: `/organizer/events/${eventId}`,
      },
    ])
    await record(asDatabase(tx), {
      actorUserId: adminUserId,
      action: 'admin.event_cancelled',
      targetType: 'event',
      targetId: eventId,
      metadata: {
        occurrences: result.cancelledOccurrences,
        notified: result.notifiedUsers,
        hasExplanation: Boolean(reason),
      },
    })
    return { event: await getOrganizerEvent(asDatabase(tx), event.organizerId, eventId), ...result }
  })
}
