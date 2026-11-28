/**
 * Communities: discovery, lifecycle, membership and resource-scoped management
 * (DOMAIN-MODEL §6/§10/§11, USER-FLOWS J3, AC-P5).
 *
 * Authorization is always derived from the actor's *current* active membership
 * row. Community managers receive no event privileges: linking an event is the
 * organizer's decision, and only their own event can be linked.
 *
 * Deletion is archival, never a cascade: the community row is soft-deleted and
 * linked events keep existing with `community_id = null`, in the same
 * transaction. The FK also enforces this if a future code path forgets.
 */
import { randomBytes } from 'node:crypto'
import { and, asc, desc, eq, inArray, isNull, ne, sql, type SQL } from 'drizzle-orm'
import type { Database } from '../../utils/db'
import { apiError, validationFailed } from '../../utils/errors'
import { isUniqueViolation } from '../../utils/db'
import {
  categories,
  cities,
  communities,
  communityCategories,
  communityMemberships,
  communityPosts,
  eventOccurrences,
  events,
  mediaAssets,
  organizerProfiles,
  userProfiles,
  users,
  type CommunityJoinPolicy,
  type CommunityStatus,
} from '../../../db/schema'
import { buildSearchText, searchTerms } from '../events/search'
import { slugifyAscii } from '../events/slug'
import { record as auditRecord } from '../audit'
import { notify } from '../notifications'
import { getBooleanSetting } from '../admin/settings'
import type {
  CityRef,
  CommunityDetail,
  CommunityMembershipView,
  CommunitySummary,
  MembershipRequestView,
  ManagedCommunityView,
} from './types'

interface CommunityRow {
  id: string
  founderId: string
  name: string
  description: string
  cityId: string | null
  joinPolicy: CommunityJoinPolicy
  publicationStatus: CommunityStatus
  slug: string
  searchText: string
  publishedAt: Date | null
  deletedAt: Date | null
  createdAt: Date
  updatedAt: Date
}

function summaryText(description: string): string {
  const text = description.replace(/\s+/g, ' ').trim()
  return text.length > 180 ? `${text.slice(0, 177)}…` : text
}

function randomCommunitySlug(name: string): string {
  const base = slugifyAscii(name)
  return `${base || 'community'}-${randomBytes(4).toString('hex')}`
}

async function resolveCategoryIds(db: Database, slugs: string[]): Promise<string[]> {
  const rows = await db
    .select({ id: categories.id, slug: categories.slug })
    .from(categories)
    .where(inArray(categories.slug, [...new Set(slugs)]))
  if (rows.length !== new Set(slugs).size) throw validationFailed({ categories: 'unknown_category' })
  return rows.map((row) => row.id)
}

async function resolveCityId(db: Database, slug: string | null | undefined): Promise<string | null | undefined> {
  if (slug === undefined) return undefined
  if (!slug) return null
  const rows = await db.select({ id: cities.id }).from(cities).where(eq(cities.slug, slug)).limit(1)
  if (!rows[0]) throw validationFailed({ city: 'unknown_city' })
  return rows[0].id
}

async function membershipRow(db: Database, communityId: string, userId: string) {
  const rows = await db
    .select()
    .from(communityMemberships)
    .where(and(eq(communityMemberships.communityId, communityId), eq(communityMemberships.userId, userId)))
    .limit(1)
  return rows[0] ?? null
}

export async function assertCommunityManager(db: Database, communityId: string, userId: string) {
  const membership = await membershipRow(db, communityId, userId)
  if (!membership || membership.status !== 'active' || membership.role !== 'manager') {
    throw apiError(403, 'FORBIDDEN', { reason: 'community_manager_required' })
  }
  return membership
}

async function managerCount(db: Database, communityId: string, excludeUserId?: string): Promise<number> {
  const conditions: SQL[] = [
    eq(communityMemberships.communityId, communityId),
    eq(communityMemberships.role, 'manager'),
    eq(communityMemberships.status, 'active'),
  ]
  if (excludeUserId) conditions.push(ne(communityMemberships.userId, excludeUserId))
  const rows = await db
    .select({ count: sql<number>`count(*)`.mapWith(Number) })
    .from(communityMemberships)
    .where(and(...conditions))
  return rows[0]?.count ?? 0
}

function viewerContext(membership: { status: string; role: string } | null, signedIn: boolean) {
  const active = membership?.status === 'active'
  return {
    authenticated: signedIn,
    membership: (membership?.status ?? null) as CommunityMembershipView['status'] | null,
    role: (membership?.role ?? null) as CommunityMembershipView['role'] | null,
    canManage: Boolean(active && membership?.role === 'manager'),
    canPost: Boolean(active),
  }
}

const publicCommunityConditions = (now: Date): SQL[] => [
  eq(communities.publicationStatus, 'published'),
  isNull(communities.deletedAt),
  sql`${communities.publishedAt} is not null and ${communities.publishedAt} <= ${now}`,
]

async function loadSummaries(
  db: Database,
  rows: CommunityRow[],
  viewerId: string | null | undefined,
  now: Date,
): Promise<CommunitySummary[]> {
  if (rows.length === 0) return []
  const ids = rows.map((row) => row.id)
  const categoryRows = await db
    .select({ communityId: communityCategories.communityId, slug: categories.slug, sortOrder: categories.sortOrder })
    .from(communityCategories)
    .innerJoin(categories, eq(categories.id, communityCategories.categoryId))
    .where(inArray(communityCategories.communityId, ids))
    .orderBy(categories.sortOrder)
  const cityIds = rows.map((row) => row.cityId).filter((id): id is string => Boolean(id))
  const cityRows = cityIds.length
    ? await db
        .select({ id: cities.id, slug: cities.slug, nameFa: cities.nameFa, nameEn: cities.nameEn })
        .from(cities)
        .where(inArray(cities.id, cityIds))
    : []
  const membershipRows = viewerId
    ? await db
        .select()
        .from(communityMemberships)
        .where(and(eq(communityMemberships.userId, viewerId), inArray(communityMemberships.communityId, ids)))
    : []
  const counts = await db
    .select({
      communityId: communityMemberships.communityId,
      members: sql<number>`count(*) filter (where ${communityMemberships.status} = 'active')`.mapWith(Number),
    })
    .from(communityMemberships)
    .where(inArray(communityMemberships.communityId, ids))
    .groupBy(communityMemberships.communityId)
  const postCounts = await db
    .select({
      communityId: communityPosts.communityId,
      posts: sql<number>`count(*) filter (where ${communityPosts.status} = 'published')`.mapWith(Number),
    })
    .from(communityPosts)
    .where(inArray(communityPosts.communityId, ids))
    .groupBy(communityPosts.communityId)
  const eventCounts = await db
    .select({
      communityId: events.communityId,
      upcoming: sql<number>`count(distinct ${events.id})`.mapWith(Number),
    })
    .from(events)
    .innerJoin(eventOccurrences, eq(eventOccurrences.eventId, events.id))
    .where(
      and(
        inArray(events.communityId, ids),
        eq(events.publicationStatus, 'published'),
        isNull(events.deletedAt),
        eq(eventOccurrences.status, 'scheduled'),
        sql`${eventOccurrences.startsAt} > ${now}`,
      ),
    )
    .groupBy(events.communityId)
  const coverRows = await db
    .select({ communityId: mediaAssets.communityId, id: mediaAssets.id })
    .from(mediaAssets)
    .where(
      and(
        inArray(mediaAssets.communityId, ids),
        eq(mediaAssets.purpose, 'community_cover'),
        eq(mediaAssets.status, 'active'),
      ),
    )
    .orderBy(desc(mediaAssets.createdAt))

  const categoriesByCommunity = new Map<string, string[]>()
  for (const row of categoryRows) {
    const list = categoriesByCommunity.get(row.communityId) ?? []
    list.push(row.slug)
    categoriesByCommunity.set(row.communityId, list)
  }
  const cityById = new Map<string, CityRef>(
    cityRows.map((row) => [row.id, { slug: row.slug, nameFa: row.nameFa, nameEn: row.nameEn }]),
  )
  const membershipByCommunity = new Map(membershipRows.map((row) => [row.communityId, row]))
  const membersByCommunity = new Map(counts.map((row) => [row.communityId, row.members]))
  const postsByCommunity = new Map(postCounts.map((row) => [row.communityId, row.posts]))
  const eventsByCommunity = new Map(eventCounts.map((row) => [row.communityId, row.upcoming]))
  const coverByCommunity = new Map<string, string>()
  for (const row of coverRows)
    if (row.communityId && !coverByCommunity.has(row.communityId)) coverByCommunity.set(row.communityId, row.id)

  return rows.map((row) => ({
    id: row.id,
    slug: row.slug,
    name: row.name,
    summary: summaryText(row.description),
    city: row.cityId ? (cityById.get(row.cityId) ?? null) : null,
    categories: categoriesByCommunity.get(row.id) ?? [],
    joinPolicy: row.joinPolicy,
    status: row.publicationStatus,
    memberCount: membersByCommunity.get(row.id) ?? 0,
    postCount: postsByCommunity.get(row.id) ?? 0,
    upcomingEventCount: eventsByCommunity.get(row.id) ?? 0,
    coverMediaId: coverByCommunity.get(row.id) ?? null,
    viewer: viewerContext(membershipByCommunity.get(row.id) ?? null, Boolean(viewerId)),
  }))
}

export interface CommunityListResult {
  items: CommunitySummary[]
  page: number
  pageSize: number
  total: number
  hasMore: boolean
}

export async function discoverCommunities(
  db: Database,
  filters: {
    q?: string | undefined
    category?: string[] | undefined
    city?: string[] | undefined
    sort?: 'active' | 'newest' | 'popular' | undefined
    page?: number | undefined
    pageSize?: number | undefined
  },
  viewerId?: string | null,
  now: Date = new Date(),
): Promise<CommunityListResult> {
  const pageSize = Math.min(Math.max(filters.pageSize ?? 12, 1), 48)
  const page = Math.max(filters.page ?? 1, 1)
  const offset = (page - 1) * pageSize
  const terms = filters.q ? searchTerms(filters.q) : []
  if (filters.q && terms.length === 0) return { items: [], page, pageSize, total: 0, hasMore: false }
  const conditions = [...publicCommunityConditions(now)]
  for (const term of terms) conditions.push(sql`${communities.searchText} like ${`%${term}%`}`)
  const list = (values: string[]) =>
    sql.join(
      values.map((value) => sql`${value}`),
      sql`, `,
    )
  if (filters.category?.length) {
    conditions.push(sql`exists (
      select 1 from community_categories cc join categories cat on cat.id = cc.category_id
       where cc.community_id = ${communities.id} and cat.slug in (${list(filters.category)})
    )`)
  }
  if (filters.city?.length) {
    conditions.push(sql`exists (
      select 1 from cities ci where ci.id = ${communities.cityId} and ci.slug in (${list(filters.city)})
    )`)
  }
  const where = and(...conditions)
  const totalRows = await db
    .select({ count: sql<number>`count(*)`.mapWith(Number) })
    .from(communities)
    .where(where)
  const memberCount = sql<number>`(select count(*) from community_memberships m where m.community_id = ${communities.id} and m.status = 'active')`
  const order =
    filters.sort === 'popular'
      ? [desc(memberCount), desc(communities.publishedAt)]
      : filters.sort === 'newest'
        ? [desc(communities.publishedAt)]
        : [
            desc(
              sql`(select max(p.created_at) from community_posts p where p.community_id = ${communities.id} and p.status = 'published')`,
            ),
            desc(communities.publishedAt),
          ]
  const rows = await db
    .select()
    .from(communities)
    .where(where)
    .orderBy(...order, asc(communities.id))
    .limit(pageSize)
    .offset(offset)
  return {
    items: await loadSummaries(db, rows, viewerId, now),
    page,
    pageSize,
    total: totalRows[0]?.count ?? 0,
    hasMore: offset + rows.length < (totalRows[0]?.count ?? 0),
  }
}

export async function findCommunityBySlug(
  db: Database,
  slug: string,
  viewerId?: string | null,
  now: Date = new Date(),
): Promise<CommunitySummary | null> {
  const rows = await db
    .select()
    .from(communities)
    .where(and(eq(communities.slug, slug), ...publicCommunityConditions(now)))
    .limit(1)
  if (!rows[0]) return null
  const summaries = await loadSummaries(db, rows, viewerId, now)
  return summaries[0] ?? null
}

export async function getCommunityDetail(
  db: Database,
  id: string,
  viewerId?: string | null,
  options: { includeUnpublished?: boolean } = {},
  now: Date = new Date(),
): Promise<CommunityDetail> {
  const conditions: SQL[] = [eq(communities.id, id), isNull(communities.deletedAt)]
  if (!options.includeUnpublished) conditions.push(...publicCommunityConditions(now))
  const rows = await db
    .select()
    .from(communities)
    .where(and(...conditions))
    .limit(1)
  const row = rows[0]
  if (!row) throw apiError(404, 'NOT_FOUND')
  const summaries = await loadSummaries(db, [row], viewerId, now)
  const summary = summaries[0]
  if (!summary) throw apiError(404, 'NOT_FOUND')
  const managerRows = await db
    .select({
      userId: communityMemberships.userId,
      role: communityMemberships.role,
      joinedAt: communityMemberships.joinedAt,
      displayName: sql<string>`coalesce(${userProfiles.displayName}, '')`.as('display_name'),
    })
    .from(communityMemberships)
    .innerJoin(users, eq(users.id, communityMemberships.userId))
    .leftJoin(userProfiles, eq(userProfiles.userId, users.id))
    .where(
      and(
        eq(communityMemberships.communityId, id),
        eq(communityMemberships.status, 'active'),
        eq(communityMemberships.role, 'manager'),
      ),
    )
    .orderBy(asc(communityMemberships.joinedAt), asc(communityMemberships.userId))
  const founderRows = await db
    .select({ userId: users.id, displayName: userProfiles.displayName })
    .from(users)
    .leftJoin(userProfiles, eq(userProfiles.userId, users.id))
    .where(eq(users.id, row.founderId))
    .limit(1)
  return {
    ...summary,
    description: row.description,
    founder: founderRows[0]
      ? { userId: founderRows[0].userId, displayName: founderRows[0].displayName ?? '' }
      : { userId: row.founderId, displayName: '' },
    managers: managerRows.map((manager) => ({
      userId: manager.userId,
      displayName: manager.displayName ?? '',
      role: 'manager',
      joinedAt: manager.joinedAt?.toISOString() ?? null,
    })),
    createdAt: row.createdAt.toISOString(),
  }
}

export async function findCommunityBySlugDetail(
  db: Database,
  slug: string,
  viewerId?: string | null,
): Promise<CommunityDetail | null> {
  const rows = await db
    .select({ id: communities.id })
    .from(communities)
    .where(and(eq(communities.slug, slug), ...publicCommunityConditions(new Date())))
    .limit(1)
  if (!rows[0]) return null
  return getCommunityDetail(db, rows[0].id, viewerId)
}

export interface CommunityInput {
  name: string
  description: string
  city?: string | null | undefined
  categories: string[]
  joinPolicy: CommunityJoinPolicy
  slug?: string | undefined
}

export async function createCommunity(db: Database, userId: string, input: CommunityInput): Promise<CommunityDetail> {
  const categoryIds = await resolveCategoryIds(db, input.categories)
  const cityId = await resolveCityId(db, input.city)
  let slug = input.slug ?? randomCommunitySlug(input.name)
  if (input.slug && !/^[a-z0-9](?:[a-z0-9-]{1,78}[a-z0-9])$/.test(input.slug)) {
    throw validationFailed({ slug: 'invalid_slug' })
  }
  const searchText = buildSearchText(input.name, input.description)
  let created: CommunityRow | undefined
  for (let attempt = 0; attempt < 3 && !created; attempt += 1) {
    try {
      created = await db.transaction(async (tx) => {
        const txDb = tx as unknown as Database
        const rows = await txDb
          .insert(communities)
          .values({
            founderId: userId,
            name: input.name,
            description: input.description,
            cityId: cityId ?? null,
            joinPolicy: input.joinPolicy,
            slug,
            searchText,
            publicationStatus: 'draft',
          })
          .returning()
        const row = rows[0]
        if (!row) throw apiError(500, 'INTERNAL')
        await txDb
          .insert(communityCategories)
          .values(categoryIds.map((categoryId) => ({ communityId: row.id, categoryId })))
        await txDb.insert(communityMemberships).values({
          communityId: row.id,
          userId,
          role: 'manager',
          status: 'active',
          joinedAt: new Date(),
        })
        await auditRecord(txDb, {
          actorUserId: userId,
          action: 'community.created',
          targetType: 'community',
          targetId: row.id,
          metadata: { slug: row.slug },
        })
        return row
      })
    } catch (error) {
      if (!isUniqueViolation(error, 'communities_slug_unique')) throw error
      if (input.slug) throw validationFailed({ slug: 'slug_taken' })
      slug = randomCommunitySlug(input.name)
    }
  }
  if (!created) throw apiError(409, 'INVALID_STATE_TRANSITION', { reason: 'slug_unavailable' })
  return getCommunityDetail(db, created.id, userId, { includeUnpublished: true })
}

export async function updateCommunity(
  db: Database,
  userId: string,
  communityId: string,
  input: {
    name?: string | undefined
    description?: string | undefined
    city?: string | null | undefined
    categories?: string[] | undefined
    joinPolicy?: CommunityJoinPolicy | undefined
  },
): Promise<CommunityDetail> {
  await assertCommunityManager(db, communityId, userId)
  const currentRows = await db
    .select()
    .from(communities)
    .where(and(eq(communities.id, communityId), isNull(communities.deletedAt)))
    .limit(1)
  const current = currentRows[0]
  if (!current) throw apiError(404, 'NOT_FOUND')
  const categoryIds = input.categories ? await resolveCategoryIds(db, input.categories) : undefined
  const cityId = input.city !== undefined ? await resolveCityId(db, input.city) : undefined
  const name = input.name ?? current.name
  const description = input.description ?? current.description
  await db.transaction(async (tx) => {
    const txDb = tx as unknown as Database
    await txDb
      .update(communities)
      .set({
        name,
        description,
        cityId: cityId === undefined ? current.cityId : cityId,
        joinPolicy: input.joinPolicy ?? current.joinPolicy,
        searchText: buildSearchText(name, description),
        updatedAt: new Date(),
      })
      .where(eq(communities.id, communityId))
    if (categoryIds) {
      await txDb.delete(communityCategories).where(eq(communityCategories.communityId, communityId))
      await txDb.insert(communityCategories).values(categoryIds.map((categoryId) => ({ communityId, categoryId })))
    }
    await auditRecord(txDb, {
      actorUserId: userId,
      action: 'community.updated',
      targetType: 'community',
      targetId: communityId,
      metadata: { fields: Object.keys(input).join(',') },
    })
  })
  return getCommunityDetail(db, communityId, userId, { includeUnpublished: true })
}

/** Draft → pending_review (new organizer) or published (established organizer). */
export async function publishCommunity(db: Database, userId: string, communityId: string): Promise<CommunityDetail> {
  await assertCommunityManager(db, communityId, userId)
  const rows = await db
    .select()
    .from(communities)
    .where(and(eq(communities.id, communityId), isNull(communities.deletedAt)))
    .limit(1)
  const row = rows[0]
  if (!row) throw apiError(404, 'NOT_FOUND')
  if (row.publicationStatus !== 'draft' && row.publicationStatus !== 'rejected') {
    throw apiError(409, 'INVALID_STATE_TRANSITION', { reason: 'not_draft' })
  }
  const trust = await db
    .select({ trustLevel: organizerProfiles.trustLevel })
    .from(organizerProfiles)
    .where(eq(organizerProfiles.userId, userId))
    .limit(1)
  const established =
    trust[0]?.trustLevel === 'established' && !(await getBooleanSetting(db, 'review.communities_require_review'))
  await db
    .update(communities)
    .set({
      publicationStatus: established ? 'published' : 'pending_review',
      publishedAt: established ? new Date() : null,
      updatedAt: new Date(),
    })
    .where(eq(communities.id, communityId))
  await auditRecord(db, {
    actorUserId: userId,
    action: established ? 'community.published' : 'community.submitted',
    targetType: 'community',
    targetId: communityId,
  })
  return getCommunityDetail(db, communityId, userId, { includeUnpublished: true })
}

export async function reviewCommunity(
  db: Database,
  adminId: string,
  communityId: string,
  decision: 'approve' | 'reject',
): Promise<CommunityDetail> {
  const rows = await db.select().from(communities).where(eq(communities.id, communityId)).limit(1)
  const row = rows[0]
  if (!row) throw apiError(404, 'NOT_FOUND')
  if (row.publicationStatus !== 'pending_review') {
    throw apiError(409, 'INVALID_STATE_TRANSITION', { reason: 'not_pending_review' })
  }
  await db
    .update(communities)
    .set({
      publicationStatus: decision === 'approve' ? 'published' : 'rejected',
      publishedAt: decision === 'approve' ? new Date() : null,
      updatedAt: new Date(),
    })
    .where(eq(communities.id, communityId))
  await auditRecord(db, {
    actorUserId: adminId,
    action: `community.${decision === 'approve' ? 'approved' : 'rejected'}`,
    targetType: 'community',
    targetId: communityId,
  })
  await notify(db, [
    {
      userId: row.founderId,
      type: decision === 'approve' ? 'community.approved' : 'community.rejected',
      payload: { communityId, name: row.name },
      linkPath: `/communities/${row.slug}`,
    },
  ])
  return getCommunityDetail(db, communityId, adminId, { includeUnpublished: true })
}

/**
 * Archive (soft delete). Linked events remain and lose only the link, in the
 * same transaction; nothing cascades into event_registrations.
 */
export async function archiveCommunity(
  db: Database,
  userId: string,
  communityId: string,
  reason: string | null,
): Promise<void> {
  await assertCommunityManager(db, communityId, userId)
  const rows = await db
    .select({ id: communities.id, name: communities.name, slug: communities.slug })
    .from(communities)
    .where(and(eq(communities.id, communityId), isNull(communities.deletedAt)))
    .limit(1)
  const row = rows[0]
  if (!row) throw apiError(404, 'NOT_FOUND')
  await db.transaction(async (tx) => {
    const txDb = tx as unknown as Database
    await txDb
      .update(events)
      .set({ communityId: null, updatedAt: new Date() })
      .where(eq(events.communityId, communityId))
    await txDb
      .update(communities)
      .set({ publicationStatus: 'archived', deletedAt: new Date(), updatedAt: new Date() })
      .where(eq(communities.id, communityId))
    await txDb
      .update(communityMemberships)
      .set({ status: 'removed', updatedAt: new Date() })
      .where(and(eq(communityMemberships.communityId, communityId), eq(communityMemberships.status, 'active')))
    await auditRecord(txDb, {
      actorUserId: userId,
      action: 'community.archived',
      targetType: 'community',
      targetId: communityId,
      metadata: { hasExplanation: Boolean(reason) },
    })
  })
}

export async function joinCommunity(
  db: Database,
  userId: string,
  communityId: string,
): Promise<CommunityMembershipView> {
  const rows = await db
    .select()
    .from(communities)
    .where(and(eq(communities.id, communityId), ...publicCommunityConditions(new Date())))
    .limit(1)
  const community = rows[0]
  if (!community) throw apiError(404, 'NOT_FOUND')
  const existing = await membershipRow(db, communityId, userId)
  if (existing?.status === 'active') throw apiError(409, 'INVALID_STATE_TRANSITION', { reason: 'already_member' })
  if (existing?.status === 'pending') throw apiError(409, 'INVALID_STATE_TRANSITION', { reason: 'already_pending' })
  const status = community.joinPolicy === 'open' ? 'active' : 'pending'
  const now = new Date()
  let joinedAt: Date | null = status === 'active' ? now : null
  if (existing) {
    const updated = await db
      .update(communityMemberships)
      .set({ status, role: 'member', joinedAt, updatedAt: now })
      .where(eq(communityMemberships.id, existing.id))
      .returning()
    joinedAt = updated[0]?.joinedAt ?? joinedAt
  } else {
    await db.insert(communityMemberships).values({
      communityId,
      userId,
      role: 'member',
      status,
      joinedAt,
    })
  }
  if (status === 'pending' && community.founderId !== userId) {
    await notify(db, [
      {
        userId: community.founderId,
        type: 'community.join_request',
        payload: { communityId, name: community.name, userId },
        linkPath: `/communities/${community.slug}/manage`,
      },
    ])
  }
  return {
    communityId,
    status,
    role: 'member',
    joinedAt: joinedAt?.toISOString() ?? null,
  }
}

export async function leaveCommunity(
  db: Database,
  userId: string,
  communityId: string,
): Promise<{ left: boolean; archived: boolean }> {
  const membership = await membershipRow(db, communityId, userId)
  if (!membership || membership.status !== 'active') throw apiError(404, 'NOT_FOUND')
  if (membership.role === 'manager') {
    const others = await managerCount(db, communityId, userId)
    const activeMembers = await db
      .select({ count: sql<number>`count(*)`.mapWith(Number) })
      .from(communityMemberships)
      .where(
        and(
          eq(communityMemberships.communityId, communityId),
          eq(communityMemberships.status, 'active'),
          ne(communityMemberships.userId, userId),
        ),
      )
    if (others === 0) {
      if ((activeMembers[0]?.count ?? 0) > 0) {
        // D-13: a sole manager must appoint a successor instead of stranding the community.
        throw apiError(409, 'INVALID_STATE_TRANSITION', { reason: 'sole_manager_must_appoint_successor' })
      }
      await db.transaction(async (tx) => {
        const txDb = tx as unknown as Database
        await txDb
          .update(events)
          .set({ communityId: null, updatedAt: new Date() })
          .where(eq(events.communityId, communityId))
        await txDb
          .update(communities)
          .set({ publicationStatus: 'archived', deletedAt: new Date(), updatedAt: new Date() })
          .where(eq(communities.id, communityId))
        await txDb
          .update(communityMemberships)
          .set({ status: 'left', updatedAt: new Date() })
          .where(and(eq(communityMemberships.communityId, communityId), eq(communityMemberships.userId, userId)))
      })
      return { left: true, archived: true }
    }
  }
  await db
    .update(communityMemberships)
    .set({ status: 'left', updatedAt: new Date() })
    .where(eq(communityMemberships.id, membership.id))
  return { left: true, archived: false }
}

export async function decideMembership(
  db: Database,
  managerId: string,
  communityId: string,
  targetUserId: string,
  decision: 'approve' | 'reject',
): Promise<{ status: string }> {
  await assertCommunityManager(db, communityId, managerId)
  const membership = await membershipRow(db, communityId, targetUserId)
  if (!membership || membership.status !== 'pending') {
    throw apiError(409, 'INVALID_STATE_TRANSITION', { reason: 'not_pending' })
  }
  const status = decision === 'approve' ? 'active' : 'rejected'
  await db
    .update(communityMemberships)
    .set({ status, joinedAt: status === 'active' ? new Date() : null, updatedAt: new Date() })
    .where(eq(communityMemberships.id, membership.id))
  const community = await db
    .select({ name: communities.name, slug: communities.slug })
    .from(communities)
    .where(eq(communities.id, communityId))
    .limit(1)
  if (community[0]) {
    await notify(db, [
      {
        userId: targetUserId,
        type: 'community.membership_decided',
        payload: { communityId, name: community[0].name, decision },
        linkPath: `/communities/${community[0].slug}`,
      },
    ])
  }
  return { status }
}

export async function listMembers(
  db: Database,
  managerId: string,
  communityId: string,
  status: 'active' | 'pending' | undefined,
): Promise<MembershipRequestView[]> {
  await assertCommunityManager(db, communityId, managerId)
  const conditions: SQL[] = [eq(communityMemberships.communityId, communityId)]
  if (status) conditions.push(eq(communityMemberships.status, status))
  else conditions.push(sql`${communityMemberships.status} in ('active','pending')`)
  const rows = await db
    .select({
      userId: communityMemberships.userId,
      status: communityMemberships.status,
      createdAt: communityMemberships.createdAt,
      displayName: sql<string>`coalesce(${userProfiles.displayName}, '')`.as('display_name'),
    })
    .from(communityMemberships)
    .innerJoin(users, eq(users.id, communityMemberships.userId))
    .leftJoin(userProfiles, eq(userProfiles.userId, users.id))
    .where(and(...conditions))
    .orderBy(asc(communityMemberships.createdAt), asc(communityMemberships.userId))
  return rows.map((row) => ({
    userId: row.userId,
    displayName: row.displayName,
    status: row.status,
    createdAt: row.createdAt.toISOString(),
  }))
}

export async function setManager(
  db: Database,
  actorId: string,
  communityId: string,
  targetUserId: string,
  makeManager: boolean,
): Promise<void> {
  await assertCommunityManager(db, communityId, actorId)
  const target = await membershipRow(db, communityId, targetUserId)
  if (!target || target.status !== 'active') throw apiError(404, 'NOT_FOUND')
  if (!makeManager && target.role === 'manager') {
    if ((await managerCount(db, communityId)) <= 1) {
      throw apiError(409, 'INVALID_STATE_TRANSITION', { reason: 'last_manager' })
    }
  }
  await db
    .update(communityMemberships)
    .set({ role: makeManager ? 'manager' : 'member', updatedAt: new Date() })
    .where(eq(communityMemberships.id, target.id))
  await auditRecord(db, {
    actorUserId: actorId,
    action: makeManager ? 'community.manager_appointed' : 'community.manager_removed',
    targetType: 'community',
    targetId: communityId,
    metadata: { targetUserId },
  })
  await notify(db, [
    {
      userId: targetUserId,
      type: 'community.role_changed',
      payload: { communityId, role: makeManager ? 'manager' : 'member' },
      linkPath: '/communities',
    },
  ])
}

/** Transfer founder + manager to an active member, leaving a manager behind. */
export async function transferCommunity(
  db: Database,
  actorId: string,
  communityId: string,
  targetUserId: string,
): Promise<void> {
  await assertCommunityManager(db, communityId, actorId)
  if (actorId === targetUserId) throw validationFailed({ userId: 'invalid' })
  const target = await membershipRow(db, communityId, targetUserId)
  if (!target || target.status !== 'active') throw apiError(404, 'NOT_FOUND')
  await db.transaction(async (tx) => {
    const txDb = tx as unknown as Database
    await txDb
      .update(communities)
      .set({ founderId: targetUserId, updatedAt: new Date() })
      .where(eq(communities.id, communityId))
    await txDb
      .update(communityMemberships)
      .set({ role: 'manager', updatedAt: new Date() })
      .where(eq(communityMemberships.id, target.id))
    await txDb
      .update(communityMemberships)
      .set({ role: 'member', updatedAt: new Date() })
      .where(and(eq(communityMemberships.communityId, communityId), eq(communityMemberships.userId, actorId)))
    await auditRecord(txDb, {
      actorUserId: actorId,
      action: 'community.ownership_transferred',
      targetType: 'community',
      targetId: communityId,
      metadata: { targetUserId },
    })
  })
  await notify(db, [
    {
      userId: targetUserId,
      type: 'community.role_changed',
      payload: { communityId, role: 'manager' },
      linkPath: '/communities',
    },
  ])
}

/** Organizer links their own event to a published community; managers cannot. */
export async function linkEventCommunity(
  db: Database,
  userId: string,
  eventId: string,
  communityId: string | null,
): Promise<{ eventId: string; communityId: string | null; communitySlug: string | null }> {
  const eventRows = await db
    .select({ id: events.id, organizerId: events.organizerId, title: events.title })
    .from(events)
    .where(and(eq(events.id, eventId), isNull(events.deletedAt)))
    .limit(1)
  const event = eventRows[0]
  if (!event) throw apiError(404, 'NOT_FOUND')
  if (event.organizerId !== userId) throw apiError(403, 'FORBIDDEN')
  let slug: string | null = null
  if (communityId) {
    const rows = await db
      .select({ slug: communities.slug })
      .from(communities)
      .where(and(eq(communities.id, communityId), ...publicCommunityConditions(new Date())))
      .limit(1)
    if (!rows[0]) throw apiError(404, 'NOT_FOUND')
    slug = rows[0].slug
  }
  await db.update(events).set({ communityId, updatedAt: new Date() }).where(eq(events.id, eventId))
  await auditRecord(db, {
    actorUserId: userId,
    action: communityId ? 'event.community_linked' : 'event.community_unlinked',
    targetType: 'event',
    targetId: eventId,
    metadata: { communityId },
  })
  return { eventId, communityId, communitySlug: slug }
}

/** Active membership row or null; the only source of posting rights. */
export async function activeMembership(db: Database, communityId: string, userId: string) {
  const row = await membershipRow(db, communityId, userId)
  return row && row.status === 'active' ? row : null
}

export async function requireActiveMembership(db: Database, communityId: string, userId: string) {
  const row = await activeMembership(db, communityId, userId)
  if (!row) throw apiError(403, 'FORBIDDEN', { reason: 'membership_required' })
  return row
}

/**
 * Communities where the acting user currently holds an active manager row.
 * Community management is resource-scoped: this read never grants rights to a
 * community the membership row does not cover.
 */
export async function listManagedCommunities(db: Database, userId: string): Promise<ManagedCommunityView[]> {
  const rows = await db
    .select({
      id: communities.id,
      slug: communities.slug,
      name: communities.name,
      status: communities.publicationStatus,
      createdAt: communities.createdAt,
      memberCount: sql<number>`
        (select count(*) from ${communityMemberships}
         where ${communityMemberships.communityId} = ${communities.id} and ${communityMemberships.status} = 'active')
      `.mapWith(Number),
      postCount: sql<number>`
        (select count(*) from ${communityPosts}
         where ${communityPosts.communityId} = ${communities.id} and ${communityPosts.status} = 'published')
      `.mapWith(Number),
      eventCount: sql<number>`
        (select count(*) from ${events}
         where ${events.communityId} = ${communities.id} and ${events.publicationStatus} = 'published'
           and ${events.deletedAt} is null)
      `.mapWith(Number),
    })
    .from(communities)
    .innerJoin(
      communityMemberships,
      and(
        eq(communityMemberships.communityId, communities.id),
        eq(communityMemberships.userId, userId),
        eq(communityMemberships.role, 'manager'),
        eq(communityMemberships.status, 'active'),
      ),
    )
    .where(isNull(communities.deletedAt))
    .orderBy(desc(communities.updatedAt))
  return rows.map((row) => ({
    id: row.id,
    slug: row.slug,
    name: row.name,
    status: row.status,
    memberCount: row.memberCount,
    postCount: row.postCount,
    eventCount: row.eventCount,
    createdAt: row.createdAt.toISOString(),
  }))
}
