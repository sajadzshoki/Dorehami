/**
 * Public discovery: search, filters, sorting, detail, organizer page.
 *
 * Visibility rules (DOMAIN-MODEL §9):
 *  - discovery lists only `published`, non-deleted events that still have a
 *    scheduled, future occurrence;
 *  - a public detail page exists for `published` events and for `cancelled`
 *    ones (registrants must still find out why), never for drafts;
 *  - `deleted_at` hides an event everywhere.
 *
 * Search is a normalized `ILIKE` per term (ADR-0010). The query is assembled
 * with bound parameters only; filter values are validated against the seeded
 * taxonomy before they reach SQL.
 */
import { and, eq, isNull, sql, type SQL } from 'drizzle-orm'
import type { Database } from '../../utils/db'
import { validationFailed } from '../../utils/errors'
import { events, eventOccurrences, organizerProfiles } from '../../../db/schema'
import { dateInZone, endOfLocalDate, isValidTimeZone, parseIsoDate, startOfLocalDate } from './time'
import { searchTerms } from './search'
import {
  loadEventBundles,
  toEventDetail,
  toEventSummary,
  toOccurrenceView,
  type EventBundle,
  type EventRow,
} from './views'
import type { EventDetail, EventFormatView, EventSummary, OccurrenceView } from './types'

export const DISCOVERY_SORTS = ['soonest', 'popular', 'newest'] as const
export type DiscoverySort = (typeof DISCOVERY_SORTS)[number]

export interface DiscoveryFilters {
  q?: string | undefined
  categories?: string[] | undefined
  cities?: string[] | undefined
  formats?: EventFormatView[] | undefined
  /** Community slug; only events linked to a published community match. */
  community?: string | undefined
  /** Gregorian `YYYY-MM-DD`, interpreted in `timezone`. */
  from?: string | undefined
  to?: string | undefined
  timezone?: string | undefined
  sort?: DiscoverySort | undefined
  page?: number | undefined
  pageSize?: number | undefined
}

export interface DiscoveryResult {
  items: EventSummary[]
  page: number
  pageSize: number
  total: number
  hasMore: boolean
}

export const MAX_PAGE_SIZE = 48

function dateBounds(filters: DiscoveryFilters): { from: Date | null; to: Date | null; timezone: string } {
  const timezone = filters.timezone && isValidTimeZone(filters.timezone) ? filters.timezone : 'Asia/Tehran'
  const fromDate = filters.from ? parseIsoDate(filters.from) : null
  const toDate = filters.to ? parseIsoDate(filters.to) : null
  if (filters.from && !fromDate) throw validationFailed({ from: 'invalid_date' })
  if (filters.to && !toDate) throw validationFailed({ to: 'invalid_date' })
  return {
    from: fromDate ? startOfLocalDate(fromDate, timezone) : null,
    to: toDate ? endOfLocalDate(toDate, timezone) : null,
    timezone,
  }
}

export function discoveryDateBounds(filters: Pick<DiscoveryFilters, 'from' | 'to' | 'timezone'>): {
  from: Date | null
  to: Date | null
} {
  const { from, to } = dateBounds(filters)
  return { from, to }
}

export async function discoverEvents(
  db: Database,
  filters: DiscoveryFilters,
  now: Date = new Date(),
  viewerId?: string | null,
): Promise<DiscoveryResult> {
  const pageSize = Math.min(Math.max(filters.pageSize ?? 12, 1), MAX_PAGE_SIZE)
  const page = Math.max(filters.page ?? 1, 1)
  const offset = (page - 1) * pageSize
  const { from, to } = dateBounds(filters)

  const terms = filters.q ? searchTerms(filters.q) : []
  if (filters.q && terms.length === 0) {
    return { items: [], page, pageSize, total: 0, hasMore: false }
  }

  const conditions: SQL[] = [
    sql`e.publication_status = 'published'`,
    sql`e.deleted_at is null`,
    sql`o.starts_at > ${now}`,
  ]
  for (const term of terms) conditions.push(sql`e.search_text like ${`%${term}%`}`)
  // Drizzle interpolates an array as one parameter per element only through
  // `inArray`; inside a raw fragment the list has to be joined explicitly.
  const list = (values: string[]) =>
    sql.join(
      values.map((value) => sql`${value}`),
      sql`, `,
    )
  if (filters.categories?.length) {
    conditions.push(sql`exists (
      select 1 from event_categories ec
        join categories c on c.id = ec.category_id
       where ec.event_id = e.id and c.slug in (${list(filters.categories)})
    )`)
  }
  if (filters.community) {
    conditions.push(sql`exists (
      select 1 from communities cm
       where cm.id = e.community_id and cm.slug = ${filters.community}
         and cm.publication_status = 'published' and cm.deleted_at is null
    )`)
  }
  if (filters.cities?.length) {
    conditions.push(sql`exists (
      select 1 from cities c where c.id = e.city_id and c.slug in (${list(filters.cities)})
    )`)
  }
  if (filters.formats?.length) {
    conditions.push(sql`e.format in (${list(filters.formats)})`)
  }

  const having: SQL[] = []
  if (from) having.push(sql`min(o.starts_at) >= ${from}`)
  if (to) having.push(sql`min(o.starts_at) <= ${to}`)
  const havingSql = having.length > 0 ? sql` having ${sql.join(having, sql` and `)}` : sql``

  const base = sql`
    from events e
    join event_occurrences o
      on o.event_id = e.id and o.status = 'scheduled' and o.starts_at > ${now}
    where ${sql.join(conditions, sql` and `)}
    group by e.id
    ${havingSql}
  `

  const sort: DiscoverySort = filters.sort ?? 'soonest'
  const orderBy =
    sort === 'newest'
      ? sql`e.published_at desc nulls last, min(o.starts_at) asc`
      : sort === 'popular'
        ? sql`(
            select coalesce(sum(pop.registered_count), 0)
              from event_occurrences pop
             where pop.event_id = e.id and pop.status = 'scheduled' and pop.starts_at > ${now}
          ) desc, min(o.starts_at) asc`
        : sql`min(o.starts_at) asc`

  const totalResult = await db.execute<{ total: number }>(sql`
    select count(*)::int as total from (select e.id ${base}) counted
  `)
  const total = Number(totalResult.rows[0]?.total ?? 0)

  const idResult = await db.execute<{ id: string }>(sql`
    select e.id, min(o.starts_at) as next_start
    ${base}
    order by ${orderBy}
    limit ${pageSize} offset ${offset}
  `)
  const ids = idResult.rows.map((row) => row.id)
  const bundles = await loadEventBundles(db, ids, viewerId)
  const items = ids.flatMap((id) => {
    const bundle = bundles.get(id)
    return bundle ? [toEventSummary(bundle, now, viewerId)] : []
  })

  return { items, page, pageSize, total, hasMore: page * pageSize < total }
}

export interface PublicEventLookup {
  userId: string | null
  isAdmin?: boolean | undefined
}

/** `null` means "no public page", which routes turn into a 404 (never a 403). */
export async function getPublicEventBySlug(
  db: Database,
  slug: string,
  viewer: PublicEventLookup,
  now: Date = new Date(),
): Promise<EventDetail | null> {
  const rows = await db
    .select()
    .from(events)
    .where(and(eq(events.slug, slug), isNull(events.deletedAt)))
    .limit(1)
  const event: EventRow | undefined = rows[0]
  if (!event) return null

  const isOwner = Boolean(viewer.userId && viewer.userId === event.organizerId)
  const isPublic = event.publicationStatus === 'published' || event.publicationStatus === 'cancelled'
  if (!isPublic && !isOwner && !viewer.isAdmin) return null

  const bundles = await loadEventBundles(db, [event.id], viewer.userId)
  const bundle: EventBundle | undefined = bundles.get(event.id)
  if (!bundle) return null
  return toEventDetail(bundle, now, { userId: viewer.userId, isAdmin: Boolean(viewer.isAdmin) })
}

export interface OrganizerPage {
  organizer: { slug: string; displayName: string; bio: string | null }
  events: EventSummary[]
}

export async function getOrganizerPage(
  db: Database,
  slug: string,
  now: Date = new Date(),
): Promise<OrganizerPage | null> {
  const rows = await db
    .select()
    .from(organizerProfiles)
    .where(and(eq(organizerProfiles.pageSlug, slug), isNull(organizerProfiles.suspendedAt)))
    .limit(1)
  const organizer = rows[0]
  if (!organizer) return null

  const eventRows = await db
    .select({ id: events.id })
    .from(events)
    .where(
      and(
        eq(events.organizerId, organizer.userId),
        eq(events.publicationStatus, 'published'),
        isNull(events.deletedAt),
      ),
    )
  const bundles = await loadEventBundles(
    db,
    eventRows.map((row) => row.id),
  )
  const items = eventRows
    .flatMap((row) => {
      const bundle = bundles.get(row.id)
      return bundle ? [toEventSummary(bundle, now)] : []
    })
    .filter((summary) => summary.nextOccurrence !== null)
    .sort((a, b) => {
      const left = a.nextOccurrence?.startsAt ?? ''
      const right = b.nextOccurrence?.startsAt ?? ''
      return left.localeCompare(right)
    })

  return {
    organizer: { slug: organizer.pageSlug, displayName: organizer.displayName, bio: organizer.bio },
    events: items,
  }
}

export interface CalendarDay {
  date: string
  items: { event: EventSummary; occurrence: OccurrenceView }[]
}

/** Calendar range, bounded so one request cannot scan the whole history. */
export async function calendarRange(
  db: Database,
  query: {
    from?: string | undefined
    to?: string | undefined
    timezone?: string | undefined
    categories?: string[] | undefined
    cities?: string[] | undefined
  },
  now: Date = new Date(),
): Promise<{ days: CalendarDay[]; from: string; to: string; timezone: string }> {
  const timezone = query.timezone && isValidTimeZone(query.timezone) ? query.timezone : 'Asia/Tehran'
  const fromDate = query.from ? parseIsoDate(query.from) : parseIsoDate(dateInZone(now, timezone))
  const toDate = query.to ? parseIsoDate(query.to) : null
  if (!fromDate) throw validationFailed({ from: 'invalid_date' })
  if (query.to && !toDate) throw validationFailed({ to: 'invalid_date' })

  const start = startOfLocalDate(fromDate, timezone)
  const end = toDate ? endOfLocalDate(toDate, timezone) : new Date(start.getTime() + 60 * 24 * 60 * 60 * 1000)
  if (end.getTime() < start.getTime()) throw validationFailed({ to: 'before_from' })
  if (end.getTime() - start.getTime() > 120 * 24 * 60 * 60 * 1000) throw validationFailed({ to: 'range_too_large' })

  const rows = await db
    .select({ id: eventOccurrences.id, eventId: eventOccurrences.eventId, startsAt: eventOccurrences.startsAt })
    .from(eventOccurrences)
    .innerJoin(events, eq(events.id, eventOccurrences.eventId))
    .where(
      and(
        eq(events.publicationStatus, 'published'),
        isNull(events.deletedAt),
        eq(eventOccurrences.status, 'scheduled'),
        sql`${eventOccurrences.startsAt} >= ${start}`,
        sql`${eventOccurrences.startsAt} <= ${end}`,
      ),
    )
    .orderBy(eventOccurrences.startsAt)
    .limit(1000)

  const eventIds = [...new Set(rows.map((row) => row.eventId))]
  const bundles = await loadEventBundles(db, eventIds)
  const byDate = new Map<string, CalendarDay['items']>()
  for (const row of rows) {
    const bundle = bundles.get(row.eventId)
    if (!bundle) continue
    if (query.categories?.length && !query.categories.some((slug) => bundle.categories.includes(slug))) continue
    if (query.cities?.length && (!bundle.city || !query.cities.includes(bundle.city.slug))) continue
    const occurrence = bundle.occurrences.find((item) => item.id === row.id)
    if (!occurrence) continue
    const date = dateInZone(row.startsAt, bundle.event.timezone)
    const list = byDate.get(date) ?? []
    list.push({ event: toEventSummary(bundle, now), occurrence: toOccurrenceView(bundle, occurrence) })
    byDate.set(date, list)
  }

  const days = [...byDate.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([date, items]) => ({ date, items }))

  return {
    days,
    from: dateInZone(start, timezone),
    to: toDate ? dateInZone(end, timezone) : dateInZone(end, timezone),
    timezone,
  }
}
