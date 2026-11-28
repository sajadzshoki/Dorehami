/** Admin event queues. Content stays owned by the organizer; admins moderate state. */
import { and, desc, eq, sql } from 'drizzle-orm'
import type { Database } from '../../utils/db'
import { eventOccurrences, eventRegistrations, events, organizerProfiles } from '../../../db/schema'
import type { AdminEventRow } from './types'

export interface AdminEventFilters {
  status?: AdminEventRow['status'] | undefined
  q?: string | undefined
  page?: number | undefined
  pageSize?: number | undefined
}

export async function listAdminEvents(
  db: Database,
  filters: AdminEventFilters = {},
): Promise<{ items: AdminEventRow[]; total: number; page: number; pageSize: number }> {
  const pageSize = Math.min(Math.max(filters.pageSize ?? 25, 1), 100)
  const page = Math.max(filters.page ?? 1, 1)
  const conditions = [sql`${events.deletedAt} is null`]
  if (filters.status) conditions.push(eq(events.publicationStatus, filters.status))
  if (filters.q) conditions.push(sql`${events.title} ilike ${`%${filters.q.trim().slice(0, 80)}%`}`)
  const where = and(...conditions)

  const rows = await db
    .select({
      id: events.id,
      slug: events.slug,
      title: events.title,
      status: events.publicationStatus,
      format: events.format,
      capacityDefault: events.capacityDefault,
      createdAt: events.createdAt,
      publishedAt: events.publishedAt,
      updatedAt: events.updatedAt,
      organizerId: organizerProfiles.userId,
      organizerSlug: organizerProfiles.pageSlug,
      organizerName: organizerProfiles.displayName,
      cityName: sql<string | null>`(
        select coalesce(c.name_en, c.slug) from cities c where c.id = ${events.cityId}
      )`,
      registeredCount: sql<number>`(
        select count(*) from ${eventRegistrations}
        where ${eventRegistrations.occurrenceId} in (
          select ${eventOccurrences.id} from ${eventOccurrences} where ${eventOccurrences.eventId} = ${events.id}
        ) and ${eventRegistrations.status} = 'confirmed'
      )`.mapWith(Number),
      occurrenceCount: sql<number>`(
        select count(*) from ${eventOccurrences} where ${eventOccurrences.eventId} = ${events.id}
      )`.mapWith(Number),
      upcomingCount: sql<number>`(
        select count(*) from ${eventOccurrences}
        where ${eventOccurrences.eventId} = ${events.id}
          and ${eventOccurrences.status} = 'scheduled' and ${eventOccurrences.startsAt} > now()
      )`.mapWith(Number),
    })
    .from(events)
    .innerJoin(organizerProfiles, eq(organizerProfiles.userId, events.organizerId))
    .where(where)
    .orderBy(desc(events.updatedAt))
    .limit(pageSize)
    .offset((page - 1) * pageSize)

  const totals = await db
    .select({ count: sql<number>`count(*)`.mapWith(Number) })
    .from(events)
    .where(where)

  return {
    items: rows.map((row) => ({
      id: row.id,
      slug: row.slug,
      title: row.title,
      status: row.status,
      format: row.format,
      organizer: { userId: row.organizerId, slug: row.organizerSlug, displayName: row.organizerName },
      city: row.cityName,
      capacityDefault: row.capacityDefault,
      registeredCount: row.registeredCount,
      occurrenceCount: row.occurrenceCount,
      upcomingCount: row.upcomingCount,
      createdAt: row.createdAt.toISOString(),
      publishedAt: row.publishedAt?.toISOString() ?? null,
      updatedAt: row.updatedAt.toISOString(),
    })),
    total: totals[0]?.count ?? 0,
    page,
    pageSize,
  }
}
