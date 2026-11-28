/**
 * Content reporting (DOMAIN-MODEL §6/§11, SECURITY-BASELINE §6).
 *
 * A report is created only after the service has resolved the target and
 * confirmed the reporter could see it. Public APIs never return report rows;
 * only a platform admin can list or resolve them. Report details are free text
 * and are never copied into notifications or audit metadata.
 */
import { and, desc, eq, inArray, isNull, sql } from 'drizzle-orm'
import type { Database } from '../../utils/db'
import { apiError } from '../../utils/errors'
import {
  comments,
  communities,
  communityPosts,
  contentReports,
  directConversations,
  directMessages,
  events,
  userProfiles,
  users,
  type ReportReason,
  type ReportStatus,
  type ReportTargetType,
} from '../../../db/schema'
import { record as auditRecord } from '../audit'
import type { ReportView } from '../communities/types'

async function targetVisible(
  db: Database,
  reporterId: string,
  targetType: ReportTargetType,
  targetId: string,
): Promise<void> {
  if (targetType === 'community') {
    const rows = await db
      .select({ id: communities.id })
      .from(communities)
      .where(
        and(
          eq(communities.id, targetId),
          eq(communities.publicationStatus, 'published'),
          isNull(communities.deletedAt),
        ),
      )
      .limit(1)
    if (!rows[0]) throw apiError(404, 'NOT_FOUND')
    return
  }
  if (targetType === 'post') {
    const rows = await db
      .select({ id: communityPosts.id })
      .from(communityPosts)
      .innerJoin(communities, eq(communities.id, communityPosts.communityId))
      .where(
        and(
          eq(communityPosts.id, targetId),
          eq(communityPosts.status, 'published'),
          eq(communities.publicationStatus, 'published'),
          isNull(communities.deletedAt),
        ),
      )
      .limit(1)
    if (!rows[0]) throw apiError(404, 'NOT_FOUND')
    return
  }
  if (targetType === 'comment') {
    const rows = await db
      .select({ id: comments.id })
      .from(comments)
      .innerJoin(communityPosts, eq(communityPosts.id, comments.postId))
      .innerJoin(communities, eq(communities.id, communityPosts.communityId))
      .where(
        and(
          eq(comments.id, targetId),
          eq(comments.status, 'published'),
          eq(communityPosts.status, 'published'),
          eq(communities.publicationStatus, 'published'),
          isNull(communities.deletedAt),
        ),
      )
      .limit(1)
    if (!rows[0]) throw apiError(404, 'NOT_FOUND')
    return
  }
  if (targetType === 'event') {
    const rows = await db
      .select({ id: events.id })
      .from(events)
      .where(and(eq(events.id, targetId), eq(events.publicationStatus, 'published'), isNull(events.deletedAt)))
      .limit(1)
    if (!rows[0]) throw apiError(404, 'NOT_FOUND')
    return
  }
  if (targetType === 'user') {
    if (targetId === reporterId) throw apiError(400, 'VALIDATION_FAILED', { fields: { targetId: 'self' } })
    const rows = await db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.id, targetId), eq(users.status, 'active')))
      .limit(1)
    if (!rows[0]) throw apiError(404, 'NOT_FOUND')
    return
  }
  // A message is reportable only by one of its two participants.
  const rows = await db
    .select({ id: directMessages.id })
    .from(directMessages)
    .innerJoin(directConversations, eq(directConversations.id, directMessages.conversationId))
    .where(
      and(
        eq(directMessages.id, targetId),
        sql`(${directConversations.participantAId} = ${reporterId} or ${directConversations.participantBId} = ${reporterId})`,
      ),
    )
    .limit(1)
  if (!rows[0]) throw apiError(404, 'NOT_FOUND')
}

export interface ReportInput {
  targetType: ReportTargetType
  targetId: string
  reason: ReportReason
  details?: string | undefined
}

export async function createReport(
  db: Database,
  reporterId: string,
  input: ReportInput,
): Promise<{ id: string; status: ReportStatus }> {
  await targetVisible(db, reporterId, input.targetType, input.targetId)
  const existing = await db
    .select({ id: contentReports.id, status: contentReports.status })
    .from(contentReports)
    .where(
      and(
        eq(contentReports.reporterId, reporterId),
        eq(contentReports.targetType, input.targetType),
        eq(contentReports.targetId, input.targetId),
        inArray(contentReports.status, ['open', 'under_review']),
      ),
    )
    .limit(1)
  if (existing[0]) return { id: existing[0].id, status: existing[0].status }
  const rows = await db
    .insert(contentReports)
    .values({
      reporterId,
      targetType: input.targetType,
      targetId: input.targetId,
      reason: input.reason,
      details: input.details ?? null,
    })
    .returning({ id: contentReports.id, status: contentReports.status })
  if (!rows[0]) throw apiError(500, 'INTERNAL')
  await auditRecord(db, {
    actorUserId: reporterId,
    action: 'content.reported',
    targetType: input.targetType,
    targetId: input.targetId,
    metadata: { category: input.reason },
  })
  return rows[0]
}

export async function listReports(
  db: Database,
  status: ReportStatus | undefined,
  page = 1,
  pageSize = 50,
): Promise<{ items: ReportView[]; total: number }> {
  const conditions = status ? [eq(contentReports.status, status)] : []
  const size = Math.min(Math.max(pageSize, 1), 100)
  const rows = await db
    .select({ report: contentReports, displayName: userProfiles.displayName })
    .from(contentReports)
    .leftJoin(users, eq(users.id, contentReports.reporterId))
    .leftJoin(userProfiles, eq(userProfiles.userId, users.id))
    .where(conditions.length ? and(...conditions) : undefined)
    .orderBy(desc(contentReports.createdAt))
    .limit(size)
    .offset((Math.max(page, 1) - 1) * size)
  const totals = await db
    .select({ count: sql<number>`count(*)`.mapWith(Number) })
    .from(contentReports)
    .where(conditions.length ? and(...conditions) : undefined)
  const items: ReportView[] = []
  for (const row of rows) {
    const target = await loadTargetPreview(db, row.report.targetType, row.report.targetId)
    items.push(
      toReportView(
        row.report,
        row.report.reporterId ? { userId: row.report.reporterId, displayName: row.displayName ?? '' } : null,
        target,
      ),
    )
  }
  return { items, total: totals[0]?.count ?? 0 }
}

export async function resolveReport(
  db: Database,
  adminId: string,
  reportId: string,
  status: 'under_review' | 'resolved_action_taken' | 'resolved_no_action',
  note: string | null,
): Promise<ReportView> {
  const rows = await db.select().from(contentReports).where(eq(contentReports.id, reportId)).limit(1)
  const report = rows[0]
  if (!report) throw apiError(404, 'NOT_FOUND')
  const terminal = status !== 'under_review'
  const updated = await db
    .update(contentReports)
    .set({
      status,
      handledBy: adminId,
      handledAt: terminal ? new Date() : null,
      resolutionNote: note,
      updatedAt: new Date(),
    })
    .where(eq(contentReports.id, reportId))
    .returning()
  await auditRecord(db, {
    actorUserId: adminId,
    action: 'content.report_resolved',
    targetType: 'content_report',
    targetId: reportId,
    metadata: { status },
  })
  const row = updated[0]
  if (!row) throw apiError(500, 'INTERNAL')
  const target = await loadTargetPreview(db, row.targetType, row.targetId)
  const reporterRows = await db
    .select({ displayName: userProfiles.displayName })
    .from(users)
    .leftJoin(userProfiles, eq(userProfiles.userId, users.id))
    .where(eq(users.id, row.reporterId))
    .limit(1)
  const adminRows = await db
    .select({ displayName: userProfiles.displayName })
    .from(users)
    .leftJoin(userProfiles, eq(userProfiles.userId, users.id))
    .where(eq(users.id, adminId))
    .limit(1)
  return toReportView(row, { userId: row.reporterId, displayName: reporterRows[0]?.displayName ?? '' }, target, {
    userId: adminId,
    displayName: adminRows[0]?.displayName ?? '',
  })
}

/**
 * Admin-queue preview of a report target. Message reports deliberately have no
 * body: D-06 keeps DMs unreadable by admins, so the queue shows only that a
 * message was reported (the reporters were its two participants).
 */
async function loadTargetPreview(
  db: Database,
  targetType: ReportTargetType,
  targetId: string,
): Promise<{ label: string; status: string | null; excerpt: string | null; href: string | null } | null> {
  if (targetType === 'community') {
    const rows = await db
      .select({ name: communities.name, slug: communities.slug, status: communities.publicationStatus })
      .from(communities)
      .where(eq(communities.id, targetId))
      .limit(1)
    const row = rows[0]
    return row ? { label: row.name, status: row.status, excerpt: null, href: `/communities/${row.slug}` } : null
  }
  if (targetType === 'post') {
    const rows = await db
      .select({
        body: communityPosts.body,
        status: communityPosts.status,
        slug: communities.slug,
        name: communities.name,
      })
      .from(communityPosts)
      .innerJoin(communities, eq(communities.id, communityPosts.communityId))
      .where(eq(communityPosts.id, targetId))
      .limit(1)
    const row = rows[0]
    return row
      ? {
          label: row.name,
          status: row.status,
          excerpt: row.body.slice(0, 160),
          href: `/communities/${row.slug}`,
        }
      : null
  }
  if (targetType === 'comment') {
    const rows = await db
      .select({
        body: comments.body,
        status: comments.status,
        slug: communities.slug,
        name: communities.name,
      })
      .from(comments)
      .innerJoin(communityPosts, eq(communityPosts.id, comments.postId))
      .innerJoin(communities, eq(communities.id, communityPosts.communityId))
      .where(eq(comments.id, targetId))
      .limit(1)
    const row = rows[0]
    return row
      ? {
          label: row.name,
          status: row.status,
          excerpt: row.body.slice(0, 160),
          href: `/communities/${row.slug}`,
        }
      : null
  }
  if (targetType === 'event') {
    const rows = await db
      .select({ title: events.title, slug: events.slug, status: events.publicationStatus })
      .from(events)
      .where(eq(events.id, targetId))
      .limit(1)
    const row = rows[0]
    return row ? { label: row.title, status: row.status, excerpt: null, href: `/events/${row.slug}` } : null
  }
  if (targetType === 'user') {
    const rows = await db
      .select({ displayName: userProfiles.displayName, status: users.status })
      .from(users)
      .leftJoin(userProfiles, eq(userProfiles.userId, users.id))
      .where(eq(users.id, targetId))
      .limit(1)
    const row = rows[0]
    return row
      ? { label: row.displayName || 'User', status: row.status, excerpt: null, href: `/profiles/${targetId}` }
      : null
  }
  return { label: 'Private message', status: null, excerpt: null, href: null }
}

function toReportView(
  row: typeof contentReports.$inferSelect,
  reporter: { userId: string; displayName: string } | null,
  target: ReportView['target'],
  handledBy: { userId: string; displayName: string } | null = null,
): ReportView {
  return {
    id: row.id,
    targetType: row.targetType,
    targetId: row.targetId,
    reason: row.reason,
    details: row.details,
    status: row.status,
    createdAt: row.createdAt.toISOString(),
    reporter,
    target,
    handledBy,
    resolutionNote: row.resolutionNote,
    handledAt: row.handledAt?.toISOString() ?? null,
  }
}
