/** Admin community queue and suspension, separate from manager operations. */
import { and, desc, eq, isNull, sql } from 'drizzle-orm'
import type { Database } from '../../utils/db'
import { communities, communityMemberships, communityPosts, userProfiles, users } from '../../../db/schema'
import { apiError } from '../../utils/errors'
import { record } from '../audit'
import { notify } from '../notifications'
import type { AdminCommunityRow } from './types'

export interface AdminCommunityFilters {
  status?: AdminCommunityRow['status'] | undefined
  page?: number | undefined
  pageSize?: number | undefined
}

export async function listAdminCommunities(
  db: Database,
  filters: AdminCommunityFilters = {},
): Promise<{ items: AdminCommunityRow[]; total: number; page: number; pageSize: number }> {
  const pageSize = Math.min(Math.max(filters.pageSize ?? 25, 1), 100)
  const page = Math.max(filters.page ?? 1, 1)
  const conditions = [isNull(communities.deletedAt)]
  if (filters.status) conditions.push(eq(communities.publicationStatus, filters.status))
  const where = and(...conditions)

  const rows = await db
    .select({
      id: communities.id,
      slug: communities.slug,
      name: communities.name,
      status: communities.publicationStatus,
      founderId: communities.founderId,
      founderName: userProfiles.displayName,
      memberCount: sql<number>`(
        select count(*) from ${communityMemberships}
        where ${communityMemberships.communityId} = ${communities.id} and ${communityMemberships.status} = 'active'
      )`.mapWith(Number),
      postCount: sql<number>`(
        select count(*) from ${communityPosts}
        where ${communityPosts.communityId} = ${communities.id} and ${communityPosts.status} = 'published'
      )`.mapWith(Number),
      createdAt: communities.createdAt,
      publishedAt: communities.publishedAt,
      deletedAt: communities.deletedAt,
    })
    .from(communities)
    .innerJoin(users, eq(users.id, communities.founderId))
    .leftJoin(userProfiles, eq(userProfiles.userId, communities.founderId))
    .where(where)
    .orderBy(desc(communities.createdAt))
    .limit(pageSize)
    .offset((page - 1) * pageSize)

  const totals = await db
    .select({ count: sql<number>`count(*)`.mapWith(Number) })
    .from(communities)
    .where(where)

  return {
    items: rows.map((row) => ({
      id: row.id,
      slug: row.slug,
      name: row.name,
      status: row.status,
      founder: { userId: row.founderId, displayName: row.founderName ?? '' },
      memberCount: row.memberCount,
      postCount: row.postCount,
      createdAt: row.createdAt.toISOString(),
      publishedAt: row.publishedAt?.toISOString() ?? null,
      deletedAt: row.deletedAt?.toISOString() ?? null,
    })),
    total: totals[0]?.count ?? 0,
    page,
    pageSize,
  }
}

/** Suspend a published community or restore a suspended one. Audited each time. */
export async function setCommunityModerationState(
  db: Database,
  adminUserId: string,
  communityId: string,
  action: 'suspend' | 'restore',
  reason: string | null,
  now: Date = new Date(),
): Promise<AdminCommunityRow> {
  return db.transaction(async (tx) => {
    const rows = await tx.select().from(communities).where(eq(communities.id, communityId)).for('update').limit(1)
    const row = rows[0]
    if (!row || row.deletedAt) throw apiError(404, 'NOT_FOUND')
    if (action === 'suspend' && row.publicationStatus !== 'published') {
      throw apiError(409, 'INVALID_STATE_TRANSITION', { reason: 'not_published' })
    }
    if (action === 'restore' && row.publicationStatus !== 'suspended') {
      throw apiError(409, 'INVALID_STATE_TRANSITION', { reason: 'not_suspended' })
    }
    await tx
      .update(communities)
      .set({
        publicationStatus: action === 'suspend' ? 'suspended' : 'published',
        publishedAt: action === 'restore' ? (row.publishedAt ?? now) : row.publishedAt,
        updatedAt: now,
      })
      .where(eq(communities.id, communityId))
    await record(tx, {
      actorUserId: adminUserId,
      action: action === 'suspend' ? 'admin.community_suspended' : 'admin.community_restored',
      targetType: 'community',
      targetId: communityId,
      metadata: { hasExplanation: Boolean(reason) },
    })
    await notify(tx, [
      {
        userId: row.founderId,
        type: action === 'suspend' ? 'community.rejected' : 'community.approved',
        payload: { communityId, name: row.name },
        linkPath: `/communities/${row.slug}`,
      },
    ])
    const updatedRows = await tx
      .select({
        id: communities.id,
        slug: communities.slug,
        name: communities.name,
        status: communities.publicationStatus,
        founderId: communities.founderId,
        founderName: userProfiles.displayName,
        memberCount: sql<number>`(
          select count(*) from ${communityMemberships}
          where ${communityMemberships.communityId} = ${communities.id} and ${communityMemberships.status} = 'active'
        )`.mapWith(Number),
        postCount: sql<number>`(
          select count(*) from ${communityPosts}
          where ${communityPosts.communityId} = ${communities.id} and ${communityPosts.status} = 'published'
        )`.mapWith(Number),
        createdAt: communities.createdAt,
        publishedAt: communities.publishedAt,
        deletedAt: communities.deletedAt,
      })
      .from(communities)
      .innerJoin(users, eq(users.id, communities.founderId))
      .leftJoin(userProfiles, eq(userProfiles.userId, communities.founderId))
      .where(eq(communities.id, communityId))
      .limit(1)
    const fresh = updatedRows[0]
    if (!fresh) throw apiError(500, 'INTERNAL')
    return {
      id: fresh.id,
      slug: fresh.slug,
      name: fresh.name,
      status: fresh.status,
      founder: { userId: fresh.founderId, displayName: fresh.founderName ?? '' },
      memberCount: fresh.memberCount,
      postCount: fresh.postCount,
      createdAt: fresh.createdAt.toISOString(),
      publishedAt: fresh.publishedAt?.toISOString() ?? null,
      deletedAt: fresh.deletedAt?.toISOString() ?? null,
    }
  })
}
