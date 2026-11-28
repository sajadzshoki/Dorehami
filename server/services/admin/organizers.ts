/** Admin organizer review reads; mutations live in the organizer service. */
import { and, desc, eq, sql } from 'drizzle-orm'
import type { Database } from '../../utils/db'
import { events, organizerProfiles, userProfiles, users } from '../../../db/schema'
import type { AdminOrganizerRow } from './types'

export interface AdminOrganizerFilters {
  status?: 'unverified' | 'pending' | 'verified' | 'rejected' | 'suspended' | undefined
  page?: number | undefined
  pageSize?: number | undefined
}

export async function listAdminOrganizers(
  db: Database,
  filters: AdminOrganizerFilters = {},
): Promise<{ items: AdminOrganizerRow[]; total: number; page: number; pageSize: number }> {
  const pageSize = Math.min(Math.max(filters.pageSize ?? 25, 1), 100)
  const page = Math.max(filters.page ?? 1, 1)
  const conditions = []
  if (filters.status === 'suspended') conditions.push(sql`${organizerProfiles.suspendedAt} is not null`)
  else if (filters.status) conditions.push(eq(organizerProfiles.verificationStatus, filters.status))
  const where = conditions.length ? and(...conditions) : undefined

  const rows = await db
    .select({
      userId: organizerProfiles.userId,
      slug: organizerProfiles.pageSlug,
      displayName: organizerProfiles.displayName,
      bio: organizerProfiles.bio,
      trustLevel: organizerProfiles.trustLevel,
      verificationStatus: organizerProfiles.verificationStatus,
      verificationRequestedAt: organizerProfiles.verificationRequestedAt,
      verificationReviewedAt: organizerProfiles.verificationReviewedAt,
      verificationNote: organizerProfiles.verificationNote,
      suspendedAt: organizerProfiles.suspendedAt,
      suspendedReason: organizerProfiles.suspendedReason,
      createdAt: organizerProfiles.createdAt,
      eventCount: sql<number>`(
        select count(*) from ${events}
        where ${events.organizerId} = ${organizerProfiles.userId} and ${events.deletedAt} is null
      )`.mapWith(Number),
      accountStatus: users.status,
      profileName: userProfiles.displayName,
    })
    .from(organizerProfiles)
    .innerJoin(users, eq(users.id, organizerProfiles.userId))
    .leftJoin(userProfiles, eq(userProfiles.userId, organizerProfiles.userId))
    .where(where)
    .orderBy(desc(organizerProfiles.verificationRequestedAt), desc(organizerProfiles.createdAt))
    .limit(pageSize)
    .offset((page - 1) * pageSize)

  const totals = await db
    .select({ count: sql<number>`count(*)`.mapWith(Number) })
    .from(organizerProfiles)
    .where(where)

  return {
    items: rows.map((row) => ({
      userId: row.userId,
      slug: row.slug,
      displayName: row.displayName || row.profileName || '',
      bio: row.bio,
      trustLevel: row.trustLevel,
      verificationStatus: row.verificationStatus,
      verificationRequestedAt: row.verificationRequestedAt?.toISOString() ?? null,
      verificationReviewedAt: row.verificationReviewedAt?.toISOString() ?? null,
      verificationNote: row.verificationNote,
      suspended: Boolean(row.suspendedAt),
      suspendedReason: row.suspendedReason,
      eventCount: row.eventCount,
      createdAt: row.createdAt.toISOString(),
    })),
    total: totals[0]?.count ?? 0,
    page,
    pageSize,
  }
}
