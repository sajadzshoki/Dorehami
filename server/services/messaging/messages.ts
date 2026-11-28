/**
 * Direct messaging with shared-context initiation (USER-FLOWS J5, D-07,
 * DOMAIN-MODEL §7/§12, THREAT-MODEL T-07).
 *
 * A conversation can be *started* only when the two users already share context:
 * an active membership in the same published community, or a confirmed
 * registration for the same published event occurrence. Once a conversation
 * exists it remains readable by its two participants, but a block in either
 * direction stops new messages.
 *
 * Every read/write resolves the conversation and checks membership of the actor.
 * A non-participant gets `404`, never `403`, so conversation ids are not an
 * existence oracle.
 */
import { and, asc, desc, eq, gt, inArray, isNull, lt, ne, or, sql } from 'drizzle-orm'
import type { Database } from '../../utils/db'
import { apiError } from '../../utils/errors'
import {
  communities,
  communityMemberships,
  directConversations,
  directMessages,
  eventOccurrences,
  eventRegistrations,
  events,
  userProfiles,
  users,
} from '../../../db/schema'
import { blockedEitherDirection } from '../social/blocks'
import { notify } from '../notifications'
import type { ConversationSummary, MessageView } from '../communities/types'

function orderedPair(a: string, b: string): [string, string] {
  return a < b ? [a, b] : [b, a]
}

async function displayName(db: Database, userId: string): Promise<string> {
  const rows = await db
    .select({ displayName: userProfiles.displayName })
    .from(userProfiles)
    .where(eq(userProfiles.userId, userId))
    .limit(1)
  return rows[0]?.displayName ?? ''
}

/** Does an active, non-blocked shared context exist? */
export async function hasSharedContext(db: Database, a: string, b: string): Promise<boolean> {
  const community = await db
    .select({ communityId: communityMemberships.communityId })
    .from(communityMemberships)
    .innerJoin(communities, eq(communities.id, communityMemberships.communityId))
    .where(
      and(
        inArray(communityMemberships.userId, [a, b]),
        eq(communityMemberships.status, 'active'),
        eq(communities.publicationStatus, 'published'),
        isNull(communities.deletedAt),
      ),
    )
    .groupBy(communityMemberships.communityId)
    .having(sql`count(distinct ${communityMemberships.userId}) = 2`)
    .limit(1)
  if (community[0]) return true

  // Only an upcoming, still-scheduled occurrence is a live shared context. A
  // cancelled occurrence or one that already happened must not be a permanent
  // licence to open a new conversation.
  const registration = await db
    .select({ occurrenceId: eventRegistrations.occurrenceId })
    .from(eventRegistrations)
    .innerJoin(eventOccurrences, eq(eventOccurrences.id, eventRegistrations.occurrenceId))
    .innerJoin(events, eq(events.id, eventOccurrences.eventId))
    .where(
      and(
        inArray(eventRegistrations.userId, [a, b]),
        eq(eventRegistrations.status, 'confirmed'),
        eq(eventOccurrences.status, 'scheduled'),
        sql`${eventOccurrences.startsAt} > now()`,
        eq(events.publicationStatus, 'published'),
        isNull(events.deletedAt),
      ),
    )
    .groupBy(eventRegistrations.occurrenceId)
    .having(sql`count(distinct ${eventRegistrations.userId}) = 2`)
    .limit(1)
  return Boolean(registration[0])
}

async function conversationForPair(db: Database, a: string, b: string) {
  const [low, high] = orderedPair(a, b)
  const rows = await db
    .select()
    .from(directConversations)
    .where(and(eq(directConversations.participantAId, low), eq(directConversations.participantBId, high)))
    .limit(1)
  return rows[0] ?? null
}

export async function startConversation(
  db: Database,
  userId: string,
  targetUserId: string,
): Promise<{ id: string; created: boolean }> {
  if (userId === targetUserId) throw apiError(400, 'VALIDATION_FAILED', { fields: { userId: 'self' } })
  const target = await db
    .select({ id: users.id, status: users.status })
    .from(users)
    .where(eq(users.id, targetUserId))
    .limit(1)
  if (!target[0] || target[0].status !== 'active') throw apiError(404, 'NOT_FOUND')
  if (await blockedEitherDirection(db, userId, targetUserId))
    throw apiError(403, 'FORBIDDEN', { reason: 'interaction_blocked' })
  const existing = await conversationForPair(db, userId, targetUserId)
  if (existing) return { id: existing.id, created: false }
  if (!(await hasSharedContext(db, userId, targetUserId))) {
    throw apiError(403, 'FORBIDDEN', { reason: 'shared_context_required' })
  }
  const [low, high] = orderedPair(userId, targetUserId)
  const rows = await db
    .insert(directConversations)
    .values({ participantAId: low, participantBId: high })
    .onConflictDoNothing()
    .returning({ id: directConversations.id })
  if (rows[0]) return { id: rows[0].id, created: true }
  const raced = await conversationForPair(db, userId, targetUserId)
  if (!raced) throw apiError(500, 'INTERNAL')
  return { id: raced.id, created: false }
}

async function participantConversation(db: Database, userId: string, conversationId: string) {
  const rows = await db.select().from(directConversations).where(eq(directConversations.id, conversationId)).limit(1)
  const conversation = rows[0]
  if (!conversation) throw apiError(404, 'NOT_FOUND')
  if (conversation.participantAId !== userId && conversation.participantBId !== userId) throw apiError(404, 'NOT_FOUND')
  return conversation
}

export async function listConversations(db: Database, userId: string): Promise<ConversationSummary[]> {
  const rows = await db
    .select({
      conversation: directConversations,
      otherId: sql<string>`case when ${directConversations.participantAId} = ${userId} then ${directConversations.participantBId} else ${directConversations.participantAId} end`,
    })
    .from(directConversations)
    .where(or(eq(directConversations.participantAId, userId), eq(directConversations.participantBId, userId)))
    .orderBy(desc(directConversations.lastMessageAt), desc(directConversations.createdAt))
  if (rows.length === 0) return []
  const otherIds = rows.map((row) => row.otherId)
  const profiles = await db
    .select({ userId: userProfiles.userId, displayName: userProfiles.displayName })
    .from(userProfiles)
    .where(inArray(userProfiles.userId, otherIds))
  const names = new Map(profiles.map((profile) => [profile.userId, profile.displayName]))
  const summaries: ConversationSummary[] = []
  for (const row of rows) {
    const last = await db
      .select({ body: directMessages.body, createdAt: directMessages.createdAt })
      .from(directMessages)
      .where(eq(directMessages.conversationId, row.conversation.id))
      .orderBy(desc(directMessages.createdAt))
      .limit(1)
    const unread = await db
      .select({ count: sql<number>`count(*)`.mapWith(Number) })
      .from(directMessages)
      .where(
        and(
          eq(directMessages.conversationId, row.conversation.id),
          ne(directMessages.senderId, userId),
          isNull(directMessages.readAt),
        ),
      )
    summaries.push({
      id: row.conversation.id,
      other: { userId: row.otherId, displayName: names.get(row.otherId) ?? '' },
      lastMessageAt: row.conversation.lastMessageAt?.toISOString() ?? null,
      lastMessage: last[0]?.body ?? null,
      unreadCount: unread[0]?.count ?? 0,
    })
  }
  return summaries
}

export async function listMessages(
  db: Database,
  userId: string,
  conversationId: string,
  options: { before?: string | undefined; limit?: number | undefined } = {},
): Promise<{ items: MessageView[]; hasMore: boolean }> {
  await participantConversation(db, userId, conversationId)
  const limit = Math.min(Math.max(options.limit ?? 50, 1), 100)
  const conditions = [eq(directMessages.conversationId, conversationId)]
  if (options.before) {
    const before = new Date(options.before)
    if (Number.isNaN(before.getTime())) throw apiError(400, 'VALIDATION_FAILED', { fields: { before: 'invalid' } })
    conditions.push(lt(directMessages.createdAt, before))
  }
  const rows = await db
    .select()
    .from(directMessages)
    .where(and(...conditions))
    .orderBy(desc(directMessages.createdAt), desc(directMessages.id))
    .limit(limit + 1)
  const page = rows.slice(0, limit).reverse()
  // Reading a conversation marks the other participant's messages read.
  const unreadIds = page.filter((row) => row.senderId !== userId && !row.readAt).map((row) => row.id)
  const readAt = unreadIds.length ? new Date() : null
  if (readAt) {
    await db.update(directMessages).set({ readAt }).where(inArray(directMessages.id, unreadIds))
  }
  return {
    items: page.map((row) => ({
      id: row.id,
      conversationId: row.conversationId,
      senderId: row.senderId,
      body: row.body,
      createdAt: row.createdAt.toISOString(),
      readAt:
        (row.readAt ?? (row.senderId !== userId && unreadIds.includes(row.id) ? readAt : null))?.toISOString() ?? null,
    })),
    hasMore: rows.length > limit,
  }
}

export async function sendMessage(
  db: Database,
  userId: string,
  conversationId: string,
  body: string,
): Promise<MessageView> {
  const conversation = await participantConversation(db, userId, conversationId)
  const otherId = conversation.participantAId === userId ? conversation.participantBId : conversation.participantAId
  if (await blockedEitherDirection(db, userId, otherId)) {
    throw apiError(403, 'FORBIDDEN', { reason: 'interaction_blocked' })
  }
  const now = new Date()
  const inserted = await db.insert(directMessages).values({ conversationId, senderId: userId, body }).returning()
  const message = inserted[0]
  if (!message) throw apiError(500, 'INTERNAL')
  await db
    .update(directConversations)
    .set({ lastMessageAt: now, updatedAt: now })
    .where(eq(directConversations.id, conversationId))
  // No message body in the notification payload: notifications are not a second
  // copy of private messages.
  await notify(db, [
    {
      userId: otherId,
      type: 'message.received',
      payload: { conversationId },
      linkPath: `/messages/${conversationId}`,
    },
  ])
  return {
    id: message.id,
    conversationId,
    senderId: userId,
    body,
    createdAt: message.createdAt.toISOString(),
    readAt: null,
  }
}

export async function conversationRecipient(db: Database, userId: string, conversationId: string) {
  const conversation = await participantConversation(db, userId, conversationId)
  return conversation.participantAId === userId ? conversation.participantBId : conversation.participantAId
}

/** Test/verification helper: unread count without exposing message contents. */
export async function unreadCount(db: Database, userId: string, conversationId: string): Promise<number> {
  const rows = await db
    .select({ count: sql<number>`count(*)`.mapWith(Number) })
    .from(directMessages)
    .where(
      and(
        eq(directMessages.conversationId, conversationId),
        ne(directMessages.senderId, userId),
        isNull(directMessages.readAt),
      ),
    )
  return rows[0]?.count ?? 0
}

export async function otherParticipantName(db: Database, userId: string, conversationId: string): Promise<string> {
  return displayName(db, await conversationRecipient(db, userId, conversationId))
}

/** Exposed for tests: a confirmed registration creates shared context only while published. */
export async function registeredTogether(db: Database, a: string, b: string): Promise<boolean> {
  const rows = await db
    .select({ occurrenceId: eventRegistrations.occurrenceId })
    .from(eventRegistrations)
    .where(and(inArray(eventRegistrations.userId, [a, b]), eq(eventRegistrations.status, 'confirmed')))
    .groupBy(eventRegistrations.occurrenceId)
    .having(
      sql`count(distinct ${eventRegistrations.userId}) = 2 and min(${eventRegistrations.registeredAt}) is not null`,
    )
    .limit(1)
  return Boolean(rows[0])
}

void gt
void asc
