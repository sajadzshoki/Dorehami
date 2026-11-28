/**
 * Community posts, comments and reactions (DOMAIN-MODEL §6, AC-P5).
 *
 * Public reads are available on published communities; writes require an active
 * membership, checked server-side on every call. Authors can edit/remove their
 * own content; managers can hide/remove any content in their community. A block
 * in either direction removes the author's content from the viewer's feed and
 * blocks interactions, without revealing that a block exists.
 */
import { and, asc, desc, eq, inArray, isNull, sql, type SQL } from 'drizzle-orm'
import type { Database } from '../../utils/db'
import { apiError } from '../../utils/errors'
import { communities, communityPosts, comments, reactions, userProfiles, users } from '../../../db/schema'
import { notify } from '../notifications'
import { record as auditRecord } from '../audit'
import { blockedEitherDirection, hiddenAuthorIds } from '../social/blocks'
import { activeMembership, requireActiveMembership } from './communities'
import type { CommentView, PostDetailView, PostView } from './types'

type ContentStatus = 'published' | 'hidden' | 'removed'

interface Viewer {
  userId: string | null
  isManager: boolean
}

async function communityContext(db: Database, communityId: string, viewerId?: string | null) {
  const rows = await db
    .select({
      id: communities.id,
      slug: communities.slug,
      name: communities.name,
      status: communities.publicationStatus,
      deletedAt: communities.deletedAt,
    })
    .from(communities)
    .where(and(eq(communities.id, communityId), isNull(communities.deletedAt)))
    .limit(1)
  const community = rows[0]
  if (!community) throw apiError(404, 'NOT_FOUND')
  const membership = viewerId ? await activeMembership(db, communityId, viewerId) : null
  const isManager = membership?.role === 'manager'
  if (community.status !== 'published' && !isManager) throw apiError(404, 'NOT_FOUND')
  return { community, membership, isManager }
}

function blockFilter(viewerId: string | undefined, authorId: SQL) {
  if (!viewerId) return undefined
  return sql`not exists (
    select 1 from user_blocks b
     where (b.blocker_id = ${viewerId} and b.blocked_id = ${authorId})
        or (b.blocked_id = ${viewerId} and b.blocker_id = ${authorId})
  )`
}

async function postRows(
  db: Database,
  communityId: string,
  viewerId: string | null | undefined,
  options: { includeModerated: boolean; limit: number; offset: number },
) {
  const conditions: SQL[] = [eq(communityPosts.communityId, communityId)]
  if (options.includeModerated) conditions.push(sql`${communityPosts.status} in ('published','hidden','removed')`)
  else conditions.push(eq(communityPosts.status, 'published'))
  const filter = blockFilter(viewerId ?? undefined, sql`${communityPosts.authorId}`)
  if (filter) conditions.push(filter)
  return db
    .select({
      post: communityPosts,
      displayName: sql<string>`coalesce(${userProfiles.displayName}, '')`.as('display_name'),
      commentCount:
        sql<number>`(select count(*) from comments c where c.post_id = ${communityPosts.id} and c.status = 'published')`.mapWith(
          Number,
        ),
      reactionCount: sql<number>`(select count(*) from reactions r where r.post_id = ${communityPosts.id})`.mapWith(
        Number,
      ),
      reactedByViewer: viewerId
        ? sql<boolean>`exists (select 1 from reactions r where r.post_id = ${communityPosts.id} and r.user_id = ${viewerId})`
        : sql<boolean>`false`,
    })
    .from(communityPosts)
    .innerJoin(users, eq(users.id, communityPosts.authorId))
    .leftJoin(userProfiles, eq(userProfiles.userId, users.id))
    .where(and(...conditions))
    .orderBy(desc(communityPosts.createdAt), desc(communityPosts.id))
    .limit(options.limit)
    .offset(options.offset)
}

function toPostView(row: Awaited<ReturnType<typeof postRows>>[number], viewer: Viewer): PostView {
  return {
    id: row.post.id,
    communityId: row.post.communityId,
    body: row.post.body,
    status: row.post.status,
    author: { userId: row.post.authorId, displayName: row.displayName },
    commentCount: row.commentCount,
    reactionCount: row.reactionCount,
    reactedByViewer: Boolean(row.reactedByViewer),
    createdAt: row.post.createdAt.toISOString(),
    editedAt: row.post.editedAt?.toISOString() ?? null,
    canEdit: viewer.userId === row.post.authorId && row.post.status === 'published',
    canModerate: viewer.isManager,
  }
}

export async function listPosts(
  db: Database,
  communityId: string,
  viewerId: string | null | undefined,
  page = 1,
  pageSize = 20,
): Promise<{ items: PostView[]; page: number; pageSize: number; hasMore: boolean }> {
  const { isManager } = await communityContext(db, communityId, viewerId)
  const size = Math.min(Math.max(pageSize, 1), 50)
  const offset = (Math.max(page, 1) - 1) * size
  const rows = await postRows(db, communityId, viewerId, { includeModerated: isManager, limit: size + 1, offset })
  const items = rows.slice(0, size).map((row) => toPostView(row, { userId: viewerId ?? null, isManager }))
  return { items, page: Math.max(page, 1), pageSize: size, hasMore: rows.length > size }
}

async function commentRows(
  db: Database,
  postId: string,
  viewerId: string | null | undefined,
  includeModerated: boolean,
) {
  const conditions: SQL[] = [eq(comments.postId, postId)]
  conditions.push(
    includeModerated ? sql`${comments.status} in ('published','hidden','removed')` : eq(comments.status, 'published'),
  )
  const filter = blockFilter(viewerId ?? undefined, sql`${comments.authorId}`)
  if (filter) conditions.push(filter)
  return db
    .select({
      comment: comments,
      displayName: sql<string>`coalesce(${userProfiles.displayName}, '')`.as('display_name'),
      reactionCount: sql<number>`(select count(*) from reactions r where r.comment_id = ${comments.id})`.mapWith(
        Number,
      ),
      reactedByViewer: viewerId
        ? sql<boolean>`exists (select 1 from reactions r where r.comment_id = ${comments.id} and r.user_id = ${viewerId})`
        : sql<boolean>`false`,
    })
    .from(comments)
    .innerJoin(users, eq(users.id, comments.authorId))
    .leftJoin(userProfiles, eq(userProfiles.userId, users.id))
    .where(and(...conditions))
    .orderBy(asc(comments.createdAt), asc(comments.id))
}

function toCommentView(row: Awaited<ReturnType<typeof commentRows>>[number], viewer: Viewer): CommentView {
  return {
    id: row.comment.id,
    postId: row.comment.postId,
    parentCommentId: row.comment.parentCommentId,
    body: row.comment.body,
    status: row.comment.status,
    author: { userId: row.comment.authorId, displayName: row.displayName },
    reactionCount: row.reactionCount,
    reactedByViewer: Boolean(row.reactedByViewer),
    createdAt: row.comment.createdAt.toISOString(),
    editedAt: row.comment.editedAt?.toISOString() ?? null,
    canEdit: viewer.userId === row.comment.authorId && row.comment.status === 'published',
    canModerate: viewer.isManager,
  }
}

export async function getPostDetail(db: Database, postId: string, viewerId?: string | null): Promise<PostDetailView> {
  const postState = await db
    .select({ post: communityPosts })
    .from(communityPosts)
    .where(eq(communityPosts.id, postId))
    .limit(1)
  const post = postState[0]?.post
  if (!post) throw apiError(404, 'NOT_FOUND')
  const context = await communityContext(db, post.communityId, viewerId)
  if (post.status !== 'published' && !context.isManager) throw apiError(404, 'NOT_FOUND')
  if (viewerId && !context.isManager && (await blockedEitherDirection(db, viewerId, post.authorId))) {
    throw apiError(404, 'NOT_FOUND')
  }
  const postRowsResult = await postRows(db, post.communityId, viewerId, {
    includeModerated: context.isManager,
    limit: 50,
    offset: 0,
  })
  const row = postRowsResult.find((item) => item.post.id === postId)
  if (!row) throw apiError(404, 'NOT_FOUND')
  const commentList = await commentRows(db, postId, viewerId, context.isManager)
  return {
    ...toPostView(row, { userId: viewerId ?? null, isManager: context.isManager }),
    comments: commentList.map((comment) =>
      toCommentView(comment, { userId: viewerId ?? null, isManager: context.isManager }),
    ),
  }
}

async function notifyCommunity(
  db: Database,
  communityId: string,
  type: 'post.comment' | 'post.reaction',
  actorId: string,
  recipientId: string,
  postId: string,
) {
  if (recipientId === actorId) return
  const rows = await db
    .select({ slug: communities.slug, name: communities.name })
    .from(communities)
    .where(eq(communities.id, communityId))
    .limit(1)
  await notify(db, [
    {
      userId: recipientId,
      type,
      payload: { communityId, communityName: rows[0]?.name ?? '', postId, actorId },
      linkPath: rows[0] ? `/communities/${rows[0].slug}?post=${postId}` : '/communities',
    },
  ])
}

export async function createPost(db: Database, userId: string, communityId: string, body: string): Promise<PostView> {
  await requireActiveMembership(db, communityId, userId)
  const rows = await db.insert(communityPosts).values({ communityId, authorId: userId, body }).returning()
  const post = rows[0]
  if (!post) throw apiError(500, 'INTERNAL')
  return {
    id: post.id,
    communityId,
    body,
    status: 'published',
    author: { userId, displayName: (await displayName(db, userId)) ?? '' },
    commentCount: 0,
    reactionCount: 0,
    reactedByViewer: false,
    createdAt: post.createdAt.toISOString(),
    editedAt: null,
    canEdit: true,
    canModerate: false,
  }
}

async function displayName(db: Database, userId: string): Promise<string | null> {
  const rows = await db
    .select({ displayName: userProfiles.displayName })
    .from(userProfiles)
    .where(eq(userProfiles.userId, userId))
    .limit(1)
  return rows[0]?.displayName ?? null
}

export async function editPost(db: Database, userId: string, postId: string, body: string): Promise<PostView> {
  const rows = await db.select().from(communityPosts).where(eq(communityPosts.id, postId)).limit(1)
  const post = rows[0]
  if (!post || post.status !== 'published') throw apiError(404, 'NOT_FOUND')
  if (post.authorId !== userId) throw apiError(403, 'FORBIDDEN')
  await communityContext(db, post.communityId, userId)
  await db
    .update(communityPosts)
    .set({ body, editedAt: new Date(), updatedAt: new Date() })
    .where(eq(communityPosts.id, postId))
  return getPostDetail(db, postId, userId)
}

export async function removePost(db: Database, userId: string, postId: string): Promise<void> {
  const rows = await db.select().from(communityPosts).where(eq(communityPosts.id, postId)).limit(1)
  const post = rows[0]
  if (!post) throw apiError(404, 'NOT_FOUND')
  const context = await communityContext(db, post.communityId, userId)
  if (post.authorId !== userId && !context.isManager) throw apiError(403, 'FORBIDDEN')
  await db.update(communityPosts).set({ status: 'removed', updatedAt: new Date() }).where(eq(communityPosts.id, postId))
  await auditRecord(db, {
    actorUserId: userId,
    action: 'community.post_removed',
    targetType: 'community_post',
    targetId: postId,
    metadata: { byAuthor: post.authorId === userId },
  })
}

export async function createComment(
  db: Database,
  userId: string,
  postId: string,
  body: string,
  parentCommentId?: string,
): Promise<CommentView> {
  const rows = await db.select().from(communityPosts).where(eq(communityPosts.id, postId)).limit(1)
  const post = rows[0]
  if (!post || post.status !== 'published') throw apiError(404, 'NOT_FOUND')
  await communityContext(db, post.communityId, userId)
  await requireActiveMembership(db, post.communityId, userId)
  if (await blockedEitherDirection(db, post.authorId, userId)) throw apiError(404, 'NOT_FOUND')
  if (parentCommentId) {
    const parentRows = await db
      .select()
      .from(comments)
      .where(and(eq(comments.id, parentCommentId), eq(comments.postId, postId)))
      .limit(1)
    const parent = parentRows[0]
    if (!parent || parent.status !== 'published') throw apiError(404, 'NOT_FOUND')
    if (parent.parentCommentId)
      throw apiError(400, 'VALIDATION_FAILED', { fields: { parentCommentId: 'one_level_only' } })
  }
  const inserted = await db
    .insert(comments)
    .values({ postId, authorId: userId, body, parentCommentId: parentCommentId ?? null })
    .returning()
  const comment = inserted[0]
  if (!comment) throw apiError(500, 'INTERNAL')
  await notifyCommunity(db, post.communityId, 'post.comment', userId, post.authorId, postId)
  return {
    id: comment.id,
    postId,
    parentCommentId: comment.parentCommentId,
    body,
    status: 'published',
    author: { userId, displayName: (await displayName(db, userId)) ?? '' },
    reactionCount: 0,
    reactedByViewer: false,
    createdAt: comment.createdAt.toISOString(),
    editedAt: null,
    canEdit: true,
    canModerate: false,
  }
}

export async function editComment(db: Database, userId: string, commentId: string, body: string): Promise<CommentView> {
  const rows = await db.select().from(comments).where(eq(comments.id, commentId)).limit(1)
  const comment = rows[0]
  if (!comment || comment.status !== 'published') throw apiError(404, 'NOT_FOUND')
  if (comment.authorId !== userId) throw apiError(403, 'FORBIDDEN')
  const postRows = await db
    .select({ communityId: communityPosts.communityId })
    .from(communityPosts)
    .where(eq(communityPosts.id, comment.postId))
    .limit(1)
  if (!postRows[0]) throw apiError(404, 'NOT_FOUND')
  await communityContext(db, postRows[0].communityId, userId)
  await db.update(comments).set({ body, editedAt: new Date(), updatedAt: new Date() }).where(eq(comments.id, commentId))
  const detail = await getPostDetail(db, comment.postId, userId)
  const updated = detail.comments.find((item) => item.id === commentId)
  if (!updated) throw apiError(404, 'NOT_FOUND')
  return updated
}

export async function removeComment(db: Database, userId: string, commentId: string): Promise<void> {
  const rows = await db.select().from(comments).where(eq(comments.id, commentId)).limit(1)
  const comment = rows[0]
  if (!comment) throw apiError(404, 'NOT_FOUND')
  const postRows = await db
    .select({ communityId: communityPosts.communityId })
    .from(communityPosts)
    .where(eq(communityPosts.id, comment.postId))
    .limit(1)
  if (!postRows[0]) throw apiError(404, 'NOT_FOUND')
  const context = await communityContext(db, postRows[0].communityId, userId)
  if (comment.authorId !== userId && !context.isManager) throw apiError(403, 'FORBIDDEN')
  await db.update(comments).set({ status: 'removed', updatedAt: new Date() }).where(eq(comments.id, commentId))
  await auditRecord(db, {
    actorUserId: userId,
    action: 'community.comment_removed',
    targetType: 'comment',
    targetId: commentId,
    metadata: { byAuthor: comment.authorId === userId },
  })
}

export async function moderateContent(
  db: Database,
  managerId: string,
  target: { type: 'post'; id: string } | { type: 'comment'; id: string },
  action: 'hide' | 'remove' | 'restore',
  reason: string | null,
  options: { asAdmin?: boolean } = {},
): Promise<void> {
  const status: ContentStatus = action === 'hide' ? 'hidden' : action === 'remove' ? 'removed' : 'published'
  if (target.type === 'post') {
    const rows = await db.select().from(communityPosts).where(eq(communityPosts.id, target.id)).limit(1)
    if (!rows[0]) throw apiError(404, 'NOT_FOUND')
    if (!options.asAdmin) {
      const context = await communityContext(db, rows[0].communityId, managerId)
      if (!context.isManager) throw apiError(403, 'FORBIDDEN')
    }
    await db
      .update(communityPosts)
      .set({ status, moderationReason: action === 'restore' ? null : reason, updatedAt: new Date() })
      .where(eq(communityPosts.id, target.id))
  } else {
    const rows = await db.select().from(comments).where(eq(comments.id, target.id)).limit(1)
    if (!rows[0]) throw apiError(404, 'NOT_FOUND')
    const postRows = await db
      .select({ communityId: communityPosts.communityId })
      .from(communityPosts)
      .where(eq(communityPosts.id, rows[0].postId))
      .limit(1)
    if (!postRows[0]) throw apiError(404, 'NOT_FOUND')
    if (!options.asAdmin) {
      const context = await communityContext(db, postRows[0].communityId, managerId)
      if (!context.isManager) throw apiError(403, 'FORBIDDEN')
    }
    await db
      .update(comments)
      .set({ status, moderationReason: action === 'restore' ? null : reason, updatedAt: new Date() })
      .where(eq(comments.id, target.id))
  }
  await auditRecord(db, {
    actorUserId: managerId,
    action: `community.${target.type}_${action}`,
    targetType: target.type === 'post' ? 'community_post' : 'comment',
    targetId: target.id,
    metadata: { hasExplanation: Boolean(reason) },
  })
}

/**
 * Toggle a like. Target must be published, belong to a community the actor is an
 * active member of, and the author must not be blocked in either direction.
 */
export async function toggleReaction(
  db: Database,
  userId: string,
  target: { type: 'post'; id: string } | { type: 'comment'; id: string },
): Promise<{ reacted: boolean; count: number }> {
  let communityId: string
  let authorId: string
  if (target.type === 'post') {
    const rows = await db.select().from(communityPosts).where(eq(communityPosts.id, target.id)).limit(1)
    if (!rows[0] || rows[0].status !== 'published') throw apiError(404, 'NOT_FOUND')
    communityId = rows[0].communityId
    authorId = rows[0].authorId
  } else {
    const rows = await db
      .select({ comment: comments, communityId: communityPosts.communityId })
      .from(comments)
      .innerJoin(communityPosts, eq(communityPosts.id, comments.postId))
      .where(eq(comments.id, target.id))
      .limit(1)
    if (!rows[0] || rows[0].comment.status !== 'published') throw apiError(404, 'NOT_FOUND')
    communityId = rows[0].communityId
    authorId = rows[0].comment.authorId
  }
  await communityContext(db, communityId, userId)
  await requireActiveMembership(db, communityId, userId)
  if (await blockedEitherDirection(db, userId, authorId)) throw apiError(404, 'NOT_FOUND')
  const existing = await db
    .select({ id: reactions.id })
    .from(reactions)
    .where(
      and(
        eq(reactions.userId, userId),
        target.type === 'post' ? eq(reactions.postId, target.id) : eq(reactions.commentId, target.id),
      ),
    )
    .limit(1)
  let reacted: boolean
  if (existing[0]) {
    await db.delete(reactions).where(eq(reactions.id, existing[0].id))
    reacted = false
  } else {
    await db.insert(reactions).values({
      userId,
      postId: target.type === 'post' ? target.id : null,
      commentId: target.type === 'comment' ? target.id : null,
    })
    reacted = true
  }
  const countRows = await db
    .select({ count: sql<number>`count(*)`.mapWith(Number) })
    .from(reactions)
    .where(target.type === 'post' ? eq(reactions.postId, target.id) : eq(reactions.commentId, target.id))
  if (reacted && target.type === 'post') {
    await notifyCommunity(db, communityId, 'post.reaction', userId, authorId, target.id)
  }
  return { reacted, count: countRows[0]?.count ?? 0 }
}

/** Feed helper shared with community detail (posts count, no N+1 in UI calls). */
export async function communityPostCount(db: Database, communityId: string): Promise<number> {
  const rows = await db
    .select({ count: sql<number>`count(*)`.mapWith(Number) })
    .from(communityPosts)
    .where(and(eq(communityPosts.communityId, communityId), eq(communityPosts.status, 'published')))
  return rows[0]?.count ?? 0
}

export async function hiddenPostIdsForViewer(db: Database, viewerId: string, postIds: string[]): Promise<Set<string>> {
  if (postIds.length === 0) return new Set()
  const authors = await db
    .select({ id: communityPosts.id, authorId: communityPosts.authorId })
    .from(communityPosts)
    .where(inArray(communityPosts.id, postIds))
  const hidden = new Set(await hiddenAuthorIds(db, viewerId))
  return new Set(authors.filter((row) => hidden.has(row.authorId)).map((row) => row.id))
}
