/**
 * AC-P5: blocking, direct-message authorization, shared-context initiation and
 * report privacy. These suites assert the *absence* of data as often as its
 * presence: a non-participant must not distinguish "forbidden" from "missing".
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { sql } from 'drizzle-orm'
import { createHarness, type Harness } from './support/auth-harness'
import { createEvent, publishEvent, register } from './support/events-harness'
import { hasSharedContext } from '../../server/services/messaging/messages'
import { activateOrganizer, signIn, type Session } from './support/events-harness'
import { createCommunity, joinCommunity, publishCommunity } from './support/community-harness'
import { startTestDatabaseServer, type TestDatabaseServer } from '../support/pg-server'
import { runMigrations } from '../support/run-migrations'
import type {
  CommunityDetail,
  ConversationSummary,
  MessageView,
  PostView,
  ReportView,
} from '../../server/services/communities/types'

const PHONE_A = '09121117001'
const PHONE_B = '09121117002'
const PHONE_C = '09121117003'

interface ErrorBody {
  error: { code: string; details?: Record<string, unknown> }
}

describe('blocking, messaging and reports', () => {
  let server: TestDatabaseServer | undefined
  let harness: Harness
  let a: Session
  let b: Session
  let c: Session
  let community: CommunityDetail

  beforeAll(async () => {
    server = await startTestDatabaseServer()
    const url = await server.createDatabase('dorehami_social')
    expect(runMigrations(url).status).toBe(0)
    harness = await createHarness({ databaseUrl: url, env: { OTP_MAX_PER_IP_PER_HOUR: '500' } })
  }, 180_000)

  afterAll(async () => {
    await harness?.close()
    await server?.stop()
  }, 60_000)

  beforeEach(async () => {
    await harness.db.execute(sql`truncate table
      system_settings,
      direct_messages, direct_conversations, content_reports, media_assets, reactions, comments,
      community_posts, community_memberships, community_categories, communities, user_blocks,
      event_registrations, event_occurrences, event_series, event_categories, events,
      organizer_profiles, notifications, otp_challenges, sessions, rate_limits,
      user_interests, user_profiles, audit_logs, users cascade`)
    harness.sms.reset()
    a = await signIn(harness, PHONE_A)
    b = await signIn(harness, PHONE_B)
    c = await signIn(harness, PHONE_C)
    await activateOrganizer(harness, a)
    community = await publishCommunity(harness, a, (await createCommunity(harness, a)).id)
    await joinCommunity(harness, b, community.id)
  })

  async function createPost(session: Session, body: string): Promise<PostView> {
    const response = await harness.call<{ data: { post: PostView } }>(
      'POST',
      `/api/v1/communities/${community.id}/posts`,
      { cookie: session.cookie, body: { body } },
    )
    expect(response.status).toBe(201)
    return response.body.data.post
  }

  async function startConversation(session: Session, target: string) {
    return harness.call<{ data: { id: string; created: boolean } }>('POST', '/api/v1/conversations', {
      cookie: session.cookie,
      body: { userId: target },
    })
  }

  it('stops treating a finished or cancelled occurrence as shared context', async () => {
    const event = await createEvent(harness, a, { capacity: 10 })
    const published = await publishEvent(harness, a, event.id)
    const occurrenceId = published.occurrences[0]!.id
    expect((await register(harness, b, occurrenceId)).status).toBe(201)
    expect((await register(harness, c, occurrenceId)).status).toBe(201)
    expect(await hasSharedContext(harness.db, b.userId, c.userId)).toBe(true)

    await harness.db.execute(sql`
      update event_occurrences set starts_at = now() - interval '1 hour', ends_at = now() - interval '30 minutes'
       where id = ${occurrenceId}
    `)
    expect(await hasSharedContext(harness.db, b.userId, c.userId)).toBe(false)

    await harness.db.execute(sql`
      update event_occurrences set starts_at = now() + interval '1 day', ends_at = now() + interval '1 day 1 hour',
        status = 'cancelled' where id = ${occurrenceId}
    `)
    expect(await hasSharedContext(harness.db, b.userId, c.userId)).toBe(false)
  })

  it('requires shared context to start a DM and keeps conversations participant-only', async () => {
    const noContext = await startConversation(c, a.userId)
    expect(noContext.status).toBe(403)
    expect((noContext.body as unknown as ErrorBody).error.details?.reason).toBe('shared_context_required')

    const started = await startConversation(a, b.userId)
    expect(started.status).toBe(201)
    expect(started.body.data.created).toBe(true)
    const conversationId = started.body.data.id
    const again = await startConversation(b, a.userId)
    expect(again.body.data).toEqual({ id: conversationId, created: false })

    const sent = await harness.call<{ data: { message: MessageView } }>(
      'POST',
      `/api/v1/conversations/${conversationId}/messages`,
      { cookie: a.cookie, body: { body: 'پیام خصوصی' } },
    )
    expect(sent.status).toBe(201)

    const outsiderRead = await harness.call<ErrorBody>('GET', `/api/v1/conversations/${conversationId}`, {
      cookie: c.cookie,
    })
    expect(outsiderRead.status).toBe(404)
    const outsiderSend = await harness.call<ErrorBody>('POST', `/api/v1/conversations/${conversationId}/messages`, {
      cookie: c.cookie,
      body: { body: 'نفوذ' },
    })
    expect(outsiderSend.status).toBe(404)
    const outsiderList = await harness.call<{ data: { conversations: ConversationSummary[] } }>(
      'GET',
      '/api/v1/conversations',
      { cookie: c.cookie },
    )
    expect(outsiderList.body.data.conversations).toEqual([])

    const read = await harness.call<{ data: { items: MessageView[] } }>(
      'GET',
      `/api/v1/conversations/${conversationId}`,
      { cookie: b.cookie },
    )
    expect(read.status).toBe(200)
    expect(read.body.data.items[0]?.body).toBe('پیام خصوصی')
    expect(read.body.data.items[0]?.readAt).not.toBeNull()

    const summary = await harness.call<{ data: { conversations: ConversationSummary[] } }>(
      'GET',
      '/api/v1/conversations',
      { cookie: b.cookie },
    )
    expect(summary.body.data.conversations[0]?.unreadCount).toBe(0)

    // The recipient's notification points at the conversation but never copies its text.
    const notifications = await harness.call<{
      data: { items: { type: string; payload: Record<string, unknown> }[] }
    }>('GET', '/api/v1/notifications', { cookie: b.cookie })
    const messageNotification = notifications.body.data.items.find((item) => item.type === 'message.received')
    expect(messageNotification?.payload).toEqual({ conversationId })
    expect(JSON.stringify(messageNotification)).not.toContain('پیام خصوصی')
  })

  it('makes blocking symmetric in effect and invisible to the blocked user', async () => {
    const conversation = await startConversation(a, b.userId)
    expect(conversation.status).toBe(201)
    const conversationId = conversation.body.data.id
    const postByB = await createPost(b, 'نوشته پیش از بلاک')
    const block = await harness.call('POST', '/api/v1/blocks', {
      cookie: a.cookie,
      body: { userId: b.userId },
    })
    expect(block.status).toBe(200)

    const feedA = await harness.call<{ data: { items: PostView[] } }>(
      'GET',
      `/api/v1/communities/${community.id}/posts`,
      { cookie: a.cookie },
    )
    expect(feedA.body.data.items.map((item) => item.id)).not.toContain(postByB.id)
    const postDetailA = await harness.call('GET', `/api/v1/posts/${postByB.id}`, { cookie: a.cookie })
    expect(postDetailA.status).toBe(404)

    // B still sees their own post and is not told about the block.
    const feedB = await harness.call<{ data: { items: PostView[] } }>(
      'GET',
      `/api/v1/communities/${community.id}/posts`,
      { cookie: b.cookie },
    )
    expect(feedB.body.data.items.map((item) => item.id)).toContain(postByB.id)
    const blockListB = await harness.call<{ data: { blockedUserIds: string[] } }>('GET', '/api/v1/blocks', {
      cookie: b.cookie,
    })
    expect(blockListB.body.data.blockedUserIds).toEqual([])

    const postByA = await createPost(a, 'نوشته مدیر')
    const blockedComment = await harness.call<ErrorBody>('POST', `/api/v1/posts/${postByA.id}/comments`, {
      cookie: b.cookie,
      body: { body: 'تلاش برای پاسخ' },
    })
    expect(blockedComment.status).toBe(404)

    const blockedMessage = await harness.call<ErrorBody>('POST', `/api/v1/conversations/${conversationId}/messages`, {
      cookie: b.cookie,
      body: { body: 'پیام پس از بلاک' },
    })
    expect(blockedMessage.status).toBe(403)

    const unblock = await harness.call('DELETE', `/api/v1/blocks/${b.userId}`, { cookie: a.cookie })
    expect(unblock.status).toBe(200)
    const afterComment = await harness.call('POST', `/api/v1/posts/${postByA.id}/comments`, {
      cookie: b.cookie,
      body: { body: 'پس از رفع بلاک' },
    })
    expect(afterComment.status).toBe(201)
  })

  it('validates report targets, deduplicates and exposes the queue only to admins', async () => {
    const post = await createPost(b, 'محتوای قابل گزارش')
    const first = await harness.call<{ data: { id: string; status: string } }>('POST', '/api/v1/reports', {
      cookie: a.cookie,
      body: { targetType: 'post', targetId: post.id, reason: 'spam', details: 'تبلیغ تکراری' },
    })
    expect(first.status).toBe(201)
    const duplicate = await harness.call<{ data: { id: string; status: string } }>('POST', '/api/v1/reports', {
      cookie: a.cookie,
      body: { targetType: 'post', targetId: post.id, reason: 'spam' },
    })
    expect(duplicate.body.data.id).toBe(first.body.data.id)

    // Once a manager hides the post it is no longer reportable by an outsider.
    await harness.call('POST', `/api/v1/posts/${post.id}/moderate`, {
      cookie: a.cookie,
      body: { action: 'hide' },
    })
    const notVisible = await harness.call<ErrorBody>('POST', '/api/v1/reports', {
      cookie: c.cookie,
      body: { targetType: 'post', targetId: post.id, reason: 'spam' },
    })
    expect(notVisible.status).toBe(404)

    const nonAdminQueue = await harness.call<ErrorBody>('GET', '/api/v1/admin/reports', { cookie: a.cookie })
    expect(nonAdminQueue.status).toBe(403)

    await harness.db.execute(sql`update users set is_platform_admin = true where id = ${a.userId}`)
    const queue = await harness.call<{ data: { items: ReportView[]; total: number } }>('GET', '/api/v1/admin/reports', {
      cookie: a.cookie,
    })
    expect(queue.status).toBe(200)
    expect(queue.body.data.items[0]?.targetId).toBe(post.id)

    const resolved = await harness.call<{ data: { report: ReportView } }>(
      'POST',
      `/api/v1/admin/reports/${first.body.data.id}/resolve`,
      { cookie: a.cookie, body: { status: 'resolved_action_taken', note: 'حذف شد' } },
    )
    expect(resolved.body.data.report.status).toBe('resolved_action_taken')
    expect(resolved.body.data.report.handledAt).not.toBeNull()
  })

  it('allows reporting a private message only by its participants', async () => {
    const conversation = await startConversation(a, b.userId)
    const conversationId = conversation.body.data.id
    const sent = await harness.call<{ data: { message: MessageView } }>(
      'POST',
      `/api/v1/conversations/${conversationId}/messages`,
      { cookie: a.cookie, body: { body: 'پیام توهین‌آمیز فرضی' } },
    )
    const messageId = sent.body.data.message.id
    const byParticipant = await harness.call('POST', '/api/v1/reports', {
      cookie: b.cookie,
      body: { targetType: 'message', targetId: messageId, reason: 'harassment' },
    })
    expect(byParticipant.status).toBe(201)
    const byOutsider = await harness.call<ErrorBody>('POST', '/api/v1/reports', {
      cookie: c.cookie,
      body: { targetType: 'message', targetId: messageId, reason: 'harassment' },
    })
    expect(byOutsider.status).toBe(404)
  })
})
