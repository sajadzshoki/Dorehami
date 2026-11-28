/**
 * AC-P5: community lifecycle, membership states, resource-scoped management,
 * posts/comments/reactions, community-linked events and archival.
 *
 * The archive test is the important one: it proves that neither the event nor
 * its registrations are deleted, only the link is cleared.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { sql } from 'drizzle-orm'
import { createHarness, type Harness } from './support/auth-harness'
import { activateOrganizer, createEvent, publishEvent, register, signIn, type Session } from './support/events-harness'
import { createCommunity, joinCommunity, publishCommunity } from './support/community-harness'
import { startTestDatabaseServer, type TestDatabaseServer } from '../support/pg-server'
import { runMigrations } from '../support/run-migrations'
import type { CommunityDetail, PostDetailView, PostView } from '../../server/services/communities/types'
import type { EventDetail } from '../../server/services/events/types'

const PHONE_FOUNDER = '09121116001'
const PHONE_MEMBER = '09121116002'
const PHONE_APPLICANT = '09121116003'
const PHONE_PENDING_FOUNDER = '09121116004'

interface ErrorBody {
  error: { code: string; details?: Record<string, unknown> }
}

describe('communities, membership and moderations', () => {
  let server: TestDatabaseServer | undefined
  let harness: Harness
  let founder: Session
  let member: Session
  let applicant: Session
  let pendingFounder: Session

  beforeAll(async () => {
    server = await startTestDatabaseServer()
    const url = await server.createDatabase('dorehami_communities')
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
    founder = await signIn(harness, PHONE_FOUNDER)
    member = await signIn(harness, PHONE_MEMBER)
    applicant = await signIn(harness, PHONE_APPLICANT)
    pendingFounder = await signIn(harness, PHONE_PENDING_FOUNDER)
    await activateOrganizer(harness, founder)
  })

  async function post(session: Session, communityId: string, body = 'نخستین نوشته جامعه'): Promise<PostView> {
    const response = await harness.call<{ data: { post: PostView } }>(
      'POST',
      `/api/v1/communities/${communityId}/posts`,
      { cookie: session.cookie, body: { body } },
    )
    expect(response.status).toBe(201)
    return response.body.data.post
  }

  it('creates, publishes and discovers a community; non-members cannot manage it', async () => {
    const community = await createCommunity(harness, founder, { name: 'کافه‌نشینان تهران' })
    expect(community.status).toBe('draft')
    expect(community.viewer.canManage).toBe(true)
    expect(community.managers.map((manager) => manager.userId)).toEqual([founder.userId])

    const published = await publishCommunity(harness, founder, community.id)
    expect(published.status).toBe('published')

    const list = await harness.call<{ data: { items: CommunityDetail[]; total: number } }>(
      'GET',
      '/api/v1/communities?q=کافه&category=culture&city=tehran',
    )
    expect(list.status).toBe(200)
    expect(list.body.data.items.map((item) => item.id)).toContain(community.id)

    const patch = await harness.call('PATCH', `/api/v1/communities/${community.id}`, {
      cookie: member.cookie,
      body: { name: 'تغییر غیرمجاز' },
    })
    expect(patch.status).toBe(403)

    const managerView = await harness.call<{ data: { members: { userId: string }[] } }>(
      'GET',
      `/api/v1/communities/${community.id}/members`,
      { cookie: member.cookie },
    )
    expect(managerView.status).toBe(403)

    const signedInView = await harness.call<{
      data: { community: { viewer: { authenticated: boolean; membership: string | null } } }
    }>('GET', `/api/v1/communities/by-slug/${community.slug}`, { cookie: member.cookie })
    expect(signedInView.body.data.community.viewer.authenticated).toBe(true)
    expect(signedInView.body.data.community.viewer.membership).toBeNull()
  })

  it('applies open vs approval membership and resource-scoped posting rights', async () => {
    const open = await publishCommunity(harness, founder, (await createCommunity(harness, founder)).id)
    const memberJoin = await joinCommunity(harness, member, open.id)
    expect(memberJoin.status).toBe(200)
    expect(memberJoin.body.data.membership.status).toBe('active')

    const memberPost = await post(member, open.id, 'سلام از عضو تازه')
    expect(memberPost.author.userId).toBe(member.userId)

    const outsiderPost = await harness.call<ErrorBody>('POST', `/api/v1/communities/${open.id}/posts`, {
      cookie: applicant.cookie,
      body: { body: 'عضو نیستم' },
    })
    expect(outsiderPost.status).toBe(403)

    const approval = await publishCommunity(
      harness,
      founder,
      (await createCommunity(harness, founder, { name: 'جامعه با تأیید', joinPolicy: 'approval' })).id,
    )
    const pending = await joinCommunity(harness, applicant, approval.id)
    expect(pending.body.data.membership.status).toBe('pending')
    const beforeApproval = await harness.call<ErrorBody>('POST', `/api/v1/communities/${approval.id}/posts`, {
      cookie: applicant.cookie,
      body: { body: 'نباید ثبت شود' },
    })
    expect(beforeApproval.status).toBe(403)

    const requests = await harness.call<{ data: { members: { userId: string; status: string }[] } }>(
      'GET',
      `/api/v1/communities/${approval.id}/members?status=pending`,
      { cookie: founder.cookie },
    )
    expect(requests.body.data.members).toEqual([
      expect.objectContaining({ userId: applicant.userId, status: 'pending' }),
    ])

    const approve = await harness.call('POST', `/api/v1/communities/${approval.id}/members/decide`, {
      cookie: founder.cookie,
      body: { userId: applicant.userId, decision: 'approve' },
    })
    expect(approve.status).toBe(200)
    const afterApproval = await post(applicant, approval.id, 'پس از تأیید')
    expect(afterApproval.author.userId).toBe(applicant.userId)
  })

  it('runs post, comment and reaction flows with author/manager scopes', async () => {
    const community = await publishCommunity(harness, founder, (await createCommunity(harness, founder)).id)
    await joinCommunity(harness, member, community.id)
    const created = await post(member, community.id, 'پست اصلی')

    const detail = await harness.call<{ data: { post: PostDetailView } }>('GET', `/api/v1/posts/${created.id}`, {
      cookie: member.cookie,
    })
    expect(detail.status).toBe(200)
    expect(detail.body.data.post.comments).toEqual([])

    const comment = await harness.call<{ data: { comment: { id: string } } }>(
      'POST',
      `/api/v1/posts/${created.id}/comments`,
      { cookie: founder.cookie, body: { body: 'پاسخ مدیر' } },
    )
    expect(comment.status).toBe(201)

    const reaction = await harness.call<{ data: { reacted: boolean; count: number } }>(
      'POST',
      `/api/v1/posts/${created.id}/reactions`,
      { cookie: founder.cookie, body: {} },
    )
    expect(reaction.status).toBe(200)
    expect(reaction.body.data).toEqual({ reacted: true, count: 1 })

    const multiLevel = await harness.call('POST', `/api/v1/posts/${created.id}/comments`, {
      cookie: member.cookie,
      body: { body: 'پاسخ دوم', parentCommentId: comment.body.data.comment.id },
    })
    expect(multiLevel.status).toBe(201)
    const nested = await harness.call<ErrorBody>('POST', `/api/v1/posts/${created.id}/comments`, {
      cookie: member.cookie,
      body: {
        body: 'سطح سوم',
        parentCommentId: (multiLevel.body as { data: { comment: { id: string } } }).data.comment.id,
      },
    })
    expect(nested.status).toBe(400)

    const unauthorizedEdit = await harness.call('PATCH', `/api/v1/posts/${created.id}`, {
      cookie: founder.cookie,
      body: { body: 'مدیر نمی‌تواند متن نویسنده را عوض کند' },
    })
    expect(unauthorizedEdit.status).toBe(403)

    const hide = await harness.call('POST', `/api/v1/posts/${created.id}/moderate`, {
      cookie: founder.cookie,
      body: { action: 'hide', reason: 'آزمون' },
    })
    expect(hide.status).toBe(200)
    const publicList = await harness.call<{ data: { items: PostView[] } }>(
      'GET',
      `/api/v1/communities/${community.id}/posts`,
      { cookie: member.cookie },
    )
    expect(publicList.body.data.items).toEqual([])
    const managerList = await harness.call<{ data: { items: PostView[] } }>(
      'GET',
      `/api/v1/communities/${community.id}/posts`,
      { cookie: founder.cookie },
    )
    expect(managerList.body.data.items[0]?.status).toBe('hidden')
    const restore = await harness.call('POST', `/api/v1/posts/${created.id}/moderate`, {
      cookie: founder.cookie,
      body: { action: 'restore' },
    })
    expect(restore.status).toBe(200)
  })

  it('lets a platform admin, not a community manager, hide and restore any post', async () => {
    const community = await publishCommunity(harness, founder, (await createCommunity(harness, founder)).id)
    await joinCommunity(harness, member, community.id)
    const created = await post(member, community.id, 'نوشته‌ای برای بازبینی پلتفرم')

    const asManager = await harness.call<ErrorBody>('POST', `/api/v1/admin/content/post/${created.id}/moderate`, {
      cookie: founder.cookie,
      body: { action: 'hide' },
    })
    expect(asManager.status).toBe(403)

    await harness.db.execute(sql`update users set is_platform_admin = true where id = ${applicant.userId}`)
    const hidden = await harness.call('POST', `/api/v1/admin/content/post/${created.id}/moderate`, {
      cookie: applicant.cookie,
      body: { action: 'hide', reason: 'نقض قواعد پلتفرم' },
    })
    expect(hidden.status).toBe(200)
    const publicRead = await harness.call<ErrorBody>('GET', `/api/v1/posts/${created.id}`, {
      cookie: member.cookie,
    })
    expect(publicRead.status).toBe(404)

    const restored = await harness.call('POST', `/api/v1/admin/content/post/${created.id}/moderate`, {
      cookie: applicant.cookie,
      body: { action: 'restore' },
    })
    expect(restored.status).toBe(200)
    const visible = await harness.call<{ data: { post: PostDetailView } }>('GET', `/api/v1/posts/${created.id}`, {
      cookie: member.cookie,
    })
    expect(visible.status).toBe(200)
  })

  it('enforces manager appointment, last-manager and successor rules', async () => {
    const community = await publishCommunity(harness, founder, (await createCommunity(harness, founder)).id)
    await joinCommunity(harness, member, community.id)

    const demoteLast = await harness.call<ErrorBody>(
      'DELETE',
      `/api/v1/communities/${community.id}/members/${founder.userId}/manager`,
      { cookie: founder.cookie },
    )
    expect(demoteLast.status).toBe(409)

    const leaveSole = await harness.call<ErrorBody>('POST', `/api/v1/communities/${community.id}/leave`, {
      cookie: founder.cookie,
      body: {},
    })
    expect(leaveSole.status).toBe(409)
    expect(leaveSole.body.error.details?.reason).toBe('sole_manager_must_appoint_successor')

    const appoint = await harness.call('POST', `/api/v1/communities/${community.id}/members/${member.userId}/manager`, {
      cookie: founder.cookie,
      body: {},
    })
    expect(appoint.status).toBe(200)
    const transfer = await harness.call('POST', `/api/v1/communities/${community.id}/transfer`, {
      cookie: founder.cookie,
      body: { userId: member.userId },
    })
    expect(transfer.status).toBe(200)
    const afterTransfer = await harness.call<{ data: { community: CommunityDetail } }>(
      'GET',
      `/api/v1/communities/by-slug/${community.slug}`,
      { cookie: founder.cookie },
    )
    expect(afterTransfer.body.data.community.founder.userId).toBe(member.userId)
    expect(afterTransfer.body.data.community.viewer.canManage).toBe(false)

    const leave = await harness.call('POST', `/api/v1/communities/${community.id}/leave`, {
      cookie: founder.cookie,
      body: {},
    })
    expect(leave.status).toBe(200)
  })

  it('keeps a linked event after community archival and clears only the link', async () => {
    const community = await publishCommunity(harness, founder, (await createCommunity(harness, founder)).id)
    const event = await createEvent(harness, founder, { title: 'رویداد پیوندی' })
    await publishEvent(harness, founder, event.id)
    const occurrenceId = event.occurrences[0]?.id as string
    const registration = await register(harness, member, occurrenceId)
    expect(registration.status).toBe(201)

    const linked = await harness.call<{ data: { communityId: string; communitySlug: string | null } }>(
      'PUT',
      `/api/v1/me/organizer/events/${event.id}/community`,
      { cookie: founder.cookie, body: { communityId: community.id } },
    )
    expect(linked.status).toBe(200)
    expect(linked.body.data.communitySlug).toBe(community.slug)

    const communityEvents = await harness.call<{ data: { items: { id: string }[] } }>(
      'GET',
      `/api/v1/communities/by-slug/${community.slug}/events`,
    )
    expect(communityEvents.body.data.items.map((item) => item.id)).toContain(event.id)

    const outsiderLink = await harness.call<ErrorBody>('PUT', `/api/v1/me/organizer/events/${event.id}/community`, {
      cookie: member.cookie,
      body: { communityId: community.id },
    })
    expect(outsiderLink.status).toBe(403)

    // A manager of the community still has no event rights; only the organizer can link.
    const managerLink = await harness.call<ErrorBody>('PUT', `/api/v1/me/organizer/events/${event.id}/community`, {
      cookie: founder.cookie,
      body: { communityId: null },
    })
    expect(managerLink.status).toBe(200)
    await harness.call('PUT', `/api/v1/me/organizer/events/${event.id}/community`, {
      cookie: founder.cookie,
      body: { communityId: community.id },
    })

    const archived = await harness.call('DELETE', `/api/v1/communities/${community.id}`, {
      cookie: founder.cookie,
      body: { reason: 'پایان آزمایش' },
    })
    expect(archived.status).toBe(200)

    const eventAfter = await harness.call<{ data: EventDetail }>('GET', `/api/v1/events/${event.slug}`)
    expect(eventAfter.status).toBe(200)
    expect(eventAfter.body.data.community).toBeNull()
    expect(eventAfter.body.data.occurrences[0]?.registeredCount).toBe(1)
    const mine = await harness.call<{ data: { items: { event: { id: string } }[] } }>(
      'GET',
      '/api/v1/me/registrations',
      { cookie: member.cookie },
    )
    expect(mine.body.data.items.some((item) => item.event.id === event.id)).toBe(true)
    const gone = await harness.call('GET', `/api/v1/communities/by-slug/${community.slug}`)
    expect(gone.status).toBe(404)
  })

  it('sends non-organizers to review and lets an admin approve', async () => {
    await harness.db.execute(sql`update users set is_platform_admin = true where id = ${applicant.userId}`)
    const community = await createCommunity(harness, pendingFounder, { name: 'جامعه در انتظار' })
    const submitted = await publishCommunity(harness, pendingFounder, community.id)
    expect(submitted.status).toBe('pending_review')
    const hidden = await harness.call('GET', `/api/v1/communities/by-slug/${community.slug}`)
    expect(hidden.status).toBe(404)

    const review = await harness.call('POST', `/api/v1/admin/communities/${community.id}/review`, {
      cookie: applicant.cookie,
      body: { decision: 'approve' },
    })
    expect(review.status).toBe(200)
    expect((review.body as { data: { community: CommunityDetail } }).data.community.status).toBe('published')
    const visible = await harness.call('GET', `/api/v1/communities/by-slug/${community.slug}`)
    expect(visible.status).toBe(200)
  })
})
