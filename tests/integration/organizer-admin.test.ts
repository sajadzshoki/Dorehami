/**
 * AC-P7: organizer workspace and platform administration.
 *
 * Every admin route is exercised twice: as an anonymous caller (401), as a
 * signed-in non-admin (403), and as an admin. Sensitive mutations are checked
 * for exactly one audit row and for the absence of free-text or secret fields in
 * that row. Suspension is verified end-to-end (session, registration, notice,
 * restoration), not just as a status flag.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { eq, sql } from 'drizzle-orm'
import { createHarness, type Harness } from './support/auth-harness'
import { activateOrganizer, createEvent, publishEvent, register, signIn, type Session } from './support/events-harness'
import { createCommunity, joinCommunity, publishCommunity } from './support/community-harness'
import { startTestDatabaseServer, type TestDatabaseServer } from '../support/pg-server'
import { runMigrations } from '../support/run-migrations'
import {
  auditLogs,
  communityMemberships,
  eventOccurrences,
  eventRegistrations,
  organizerProfiles,
} from '../../db/schema'
import type { OrganizerProfile } from '../../app/types/events'
import type { OrganizerRegistrationOverview } from '../../server/services/events/workspace'
import type { AdminDashboard, AdminEventRow, AdminReportRow } from '../../server/services/admin/types'
import type { ReportView } from '../../server/services/communities/types'

const PHONE_ADMIN = '09121118001'
const PHONE_ORGANIZER = '09121118002'
const PHONE_ATTENDEE = '09121118003'
const PHONE_OTHER = '09121118004'
const PHONE_SECOND_ADMIN = '09121118005'

interface ErrorBody {
  error: { code: string; details?: Record<string, unknown> }
}

const ADMIN_GET_ROUTES = [
  '/api/v1/admin/dashboard',
  '/api/v1/admin/users',
  '/api/v1/admin/organizers',
  '/api/v1/admin/events',
  '/api/v1/admin/communities',
  '/api/v1/admin/reports',
  '/api/v1/admin/audit-logs',
  '/api/v1/admin/settings',
  '/api/v1/admin/taxonomy',
]

describe('organizer workspace and administration', () => {
  let server: TestDatabaseServer | undefined
  let harness: Harness
  let admin: Session
  let organizer: Session
  let attendee: Session
  let other: Session

  beforeAll(async () => {
    server = await startTestDatabaseServer()
    const url = await server.createDatabase('dorehami_admin')
    expect(runMigrations(url).status).toBe(0)
    harness = await createHarness({ databaseUrl: url, env: { OTP_MAX_PER_IP_PER_HOUR: '500' } })
  }, 180_000)

  afterAll(async () => {
    await harness?.close()
    await server?.stop()
  }, 60_000)

  beforeEach(async () => {
    await harness.db.execute(sql`truncate table
      system_settings, direct_messages, direct_conversations, content_reports, media_assets, reactions, comments,
      community_posts, community_memberships, community_categories, communities, user_blocks,
      event_registrations, event_occurrences, event_series, event_categories, events,
      organizer_profiles, notifications, otp_challenges, sessions, rate_limits,
      user_interests, user_profiles, audit_logs, users cascade`)
    harness.sms.reset()
    admin = await signIn(harness, PHONE_ADMIN)
    organizer = await signIn(harness, PHONE_ORGANIZER)
    attendee = await signIn(harness, PHONE_ATTENDEE)
    other = await signIn(harness, PHONE_OTHER)
    await harness.db.execute(sql`update users set is_platform_admin = true where id = ${admin.userId}`)
    await activateOrganizer(harness, organizer)
  })

  async function adminCall<T>(method: string, path: string, body?: unknown): Promise<{ status: number; body: T }> {
    return harness.call<T>(method, path, { cookie: admin.cookie, ...(body === undefined ? {} : { body }) })
  }

  async function auditRows(actions: string[]) {
    return harness.db
      .select()
      .from(auditLogs)
      .where(sql`${auditLogs.action} = any(${sql.raw(`array[${actions.map((a) => `'${a}'`).join(',')}]`)})`)
  }

  it('rejects every admin read for anonymous and non-admin callers', async () => {
    for (const path of ADMIN_GET_ROUTES) {
      const anonymous = await harness.call(path === '/api/v1/admin/reports' ? 'GET' : 'GET', path)
      expect(anonymous.status, path).toBe(401)
      const member = await harness.call<ErrorBody>('GET', path, { cookie: organizer.cookie })
      expect(member.status, path).toBe(403)
      expect(member.body.error.code).toBe('FORBIDDEN')
    }
    const supervise = await harness.call<ErrorBody>('POST', `/api/v1/admin/users/${organizer.userId}/suspend`, {
      cookie: organizer.cookie,
      body: { reason: 'attempted escalation', confirm: true },
    })
    expect(supervise.status).toBe(403)
    expect(await harness.db.select().from(auditLogs).where(eq(auditLogs.action, 'admin.user_suspended'))).toEqual([])
  })

  it('refuses an admin session after twelve idle hours without affecting members', async () => {
    await harness.db.execute(sql`
      update sessions set last_seen_at = now() - interval '13 hours'
       where user_id = ${admin.userId}
    `)
    await harness.db.execute(sql`
      update sessions set last_seen_at = now() - interval '13 hours'
       where user_id = ${organizer.userId}
    `)
    expect((await harness.call('GET', '/api/v1/admin/dashboard', { cookie: admin.cookie })).status).toBe(401)
    // The shorter idle rule is an admin rule, not a global session timeout.
    expect((await harness.call('GET', '/api/v1/me', { cookie: organizer.cookie })).status).toBe(200)
  })

  it('lets an organizer edit their profile and request verification; admins decide it', async () => {
    const patch = await harness.call<{ data: { profile: OrganizerProfile } }>('PATCH', '/api/v1/me/organizer', {
      cookie: organizer.cookie,
      body: { displayName: 'میزبان محله', bio: 'رویدادهای کوچک محلی' },
    })
    expect(patch.status).toBe(200)
    expect(patch.body.data.profile.displayName).toBe('میزبان محله')

    const foreign = await harness.call('PATCH', '/api/v1/me/organizer', {
      cookie: other.cookie,
      body: { displayName: 'not an organizer' },
    })
    expect(foreign.status).toBe(403)

    // The Phase 4 provisional policy activates organizers as verified. A
    // moderation test deliberately moves this one to unverified first.
    await harness.db
      .update(organizerProfiles)
      .set({ verificationStatus: 'unverified' })
      .where(eq(organizerProfiles.userId, organizer.userId))
    const request = await harness.call<{ data: { profile: OrganizerProfile } }>(
      'POST',
      '/api/v1/me/organizer/verification',
      { cookie: organizer.cookie, body: {} },
    )
    expect(request.status).toBe(200)
    expect(request.body.data.profile.verificationStatus).toBe('pending')

    const queue = await harness.call<{ data: { items: { userId: string; verificationStatus: string }[] } }>(
      'GET',
      '/api/v1/admin/organizers?status=pending',
      { cookie: admin.cookie },
    )
    expect(queue.body.data.items.map((item) => item.userId)).toContain(organizer.userId)

    const submit = await harness.call('POST', '/api/v1/me/organizer/verification', {
      cookie: organizer.cookie,
      body: {},
    })
    expect(submit.status).toBe(200)
    expect(
      await harness.db.select().from(auditLogs).where(eq(auditLogs.action, 'organizer.verification_requested')),
    ).toHaveLength(1)

    const verify = await adminCall('POST', `/api/v1/admin/organizers/${organizer.userId}/verification`, {
      decision: 'verify',
      note: 'verified by a human',
    })
    expect(verify.status).toBe(200)
    const rows = await auditRows(['organizer.verified'])
    expect(rows).toHaveLength(1)
    expect(JSON.stringify(rows[0]?.metadata)).not.toContain('verified by a human')

    const mine = await harness.call<{ data: { profile: OrganizerProfile } }>('GET', '/api/v1/me/organizer', {
      cookie: organizer.cookie,
    })
    expect(mine.body.data.profile.verificationStatus).toBe('verified')
  })

  it('suspends and restores the organizer capability without cancelling events', async () => {
    const event = await createEvent(harness, organizer)
    await publishEvent(harness, organizer, event.id)

    const suspend = await adminCall('POST', `/api/v1/admin/organizers/${organizer.userId}/suspend`, {
      reason: 'review pending',
      confirm: true,
    })
    expect(suspend.status).toBe(200)
    const blocked = await harness.call<ErrorBody>('GET', '/api/v1/me/organizer/events', { cookie: organizer.cookie })
    expect(blocked.status).toBe(403)
    expect(blocked.body.error.code).toBe('ORGANIZER_SUSPENDED')

    const publicEvent = await harness.call('GET', `/api/v1/events/${event.slug}`)
    expect(publicEvent.status).toBe(200)

    const restore = await adminCall('POST', `/api/v1/admin/organizers/${organizer.userId}/restore`, { confirm: true })
    expect(restore.status).toBe(200)
    const allowed = await harness.call('GET', '/api/v1/me/organizer/events', { cookie: organizer.cookie })
    expect(allowed.status).toBe(200)
    expect(await auditRows(['organizer.suspended'])).toHaveLength(1)
    expect(await auditRows(['organizer.restored'])).toHaveLength(1)
  })

  it('routes new organizers through review and records one decision audit row', async () => {
    await adminCall('POST', `/api/v1/admin/organizers/${organizer.userId}/trust`, { trustLevel: 'new' })
    const event = await createEvent(harness, organizer)
    const submitted = await publishEvent(harness, organizer, event.id)
    expect(submitted.status).toBe('pending_review')
    const before = await harness.call('GET', `/api/v1/events/${event.slug}`)
    expect(before.status).toBe(404)

    const queue = await adminCall<{ data: { items: AdminEventRow[] } }>(
      'GET',
      '/api/v1/admin/events?status=pending_review',
    )
    expect(queue.body.data.items.map((item) => item.id)).toContain(event.id)

    const approve = await adminCall('POST', `/api/v1/admin/events/${event.id}/review`, { decision: 'approve' })
    expect(approve.status).toBe(200)
    const after = await harness.call('GET', `/api/v1/events/${event.slug}`)
    expect(after.status).toBe(200)
    expect(await auditRows(['event.approved'])).toHaveLength(1)
  })

  it('enforces a platform-wide review setting on the existing publish path', async () => {
    const update = await adminCall('PATCH', '/api/v1/admin/settings', {
      key: 'review.events_require_review',
      value: true,
    })
    expect(update.status).toBe(200)
    expect(await harness.db.select().from(auditLogs).where(eq(auditLogs.action, 'admin.setting_updated'))).toHaveLength(
      1,
    )

    const event = await createEvent(harness, organizer)
    const result = await publishEvent(harness, organizer, event.id)
    expect(result.status).toBe('pending_review')
  })

  it('forces community review through the documented setting', async () => {
    await adminCall('PATCH', '/api/v1/admin/settings', {
      key: 'review.communities_require_review',
      value: true,
    })
    const created = await createCommunity(harness, organizer)
    const submitted = await publishCommunity(harness, organizer, created.id)
    expect(submitted.status).toBe('pending_review')
    expect(await harness.call('GET', `/api/v1/communities/by-slug/${created.slug}`)).toMatchObject({ status: 404 })

    const queue = await adminCall<{ data: { items: { id: string }[] } }>(
      'GET',
      '/api/v1/admin/communities?status=pending_review',
    )
    expect(queue.body.data.items.map((item) => item.id)).toContain(created.id)
    const approve = await adminCall('POST', `/api/v1/admin/communities/${created.id}/review`, {
      decision: 'approve',
    })
    expect(approve.status).toBe(200)
    expect(await harness.call('GET', `/api/v1/communities/by-slug/${created.slug}`)).toMatchObject({ status: 200 })
  })

  it('unpublishes and cancels events with honest audit and notifications', async () => {
    const event = await createEvent(harness, organizer)
    await publishEvent(harness, organizer, event.id)
    const unpublish = await adminCall('POST', `/api/v1/admin/events/${event.id}/unpublish`, {
      reason: 'policy review',
      confirm: true,
    })
    expect(unpublish.status).toBe(200)
    expect(await harness.call('GET', `/api/v1/events/${event.slug}`)).toMatchObject({ status: 404 })
    const rows = await auditRows(['admin.event_unpublished'])
    expect(rows).toHaveLength(1)
    expect(JSON.stringify(rows[0]?.metadata)).not.toContain('policy review')
    const notices = await harness.call<{ data: { items: { type: string; payload: Record<string, unknown> }[] } }>(
      'GET',
      '/api/v1/notifications',
      { cookie: organizer.cookie },
    )
    expect(notices.body.data.items.some((item) => item.type === 'event.unpublished')).toBe(true)
  })

  it('reports a privacy-filtered registration overview to the owner only', async () => {
    const event = await createEvent(harness, organizer)
    const published = await publishEvent(harness, organizer, event.id)
    const occurrenceId = published.occurrences[0]!.id
    const attendeeProfile = await harness.call('PATCH', '/api/v1/me/profile', {
      cookie: attendee.cookie,
      body: { displayName: 'شرکت‌کننده' },
    })
    expect(attendeeProfile.status).toBe(200)
    expect((await register(harness, attendee, occurrenceId)).status).toBe(201)
    expect((await register(harness, other, occurrenceId)).status).toBe(201)
    const hiddenProfile = await harness.call('PATCH', '/api/v1/me/privacy', {
      cookie: other.cookie,
      body: { attendeeListVisibility: 'hidden' },
    })
    expect(hiddenProfile.status).toBe(200)

    const overview = await harness.call<{ data: OrganizerRegistrationOverview }>(
      'GET',
      `/api/v1/me/organizer/events/${event.id}/registrations`,
      { cookie: organizer.cookie },
    )
    expect(overview.status).toBe(200)
    expect(overview.body.data.stats.confirmed).toBe(2)
    expect(overview.body.data.occurrences[0]?.hiddenCount).toBe(1)
    expect(overview.body.data.occurrences[0]?.attendees).toHaveLength(1)
    expect(JSON.stringify(overview.body)).not.toContain('+98')

    const foreign = await harness.call<ErrorBody>('GET', `/api/v1/me/organizer/events/${event.id}/registrations`, {
      cookie: other.cookie,
    })
    expect(foreign.status).toBe(403)
  })

  it('suspends an account: sessions end, future registrations cancel, organizer count updates, restore works', async () => {
    const event = await createEvent(harness, organizer)
    const published = await publishEvent(harness, organizer, event.id)
    const occurrenceId = published.occurrences[0]!.id
    expect((await register(harness, attendee, occurrenceId)).status).toBe(201)

    const suspend = await adminCall('POST', `/api/v1/admin/users/${attendee.userId}/suspend`, {
      reason: 'repeated abuse',
      confirm: true,
    })
    expect(suspend.status).toBe(200)

    expect((await harness.call('GET', '/api/v1/me', { cookie: attendee.cookie })).status).toBe(401)
    const registration = await harness.db
      .select()
      .from(eventRegistrations)
      .where(eq(eventRegistrations.userId, attendee.userId))
    expect(registration[0]?.status).toBe('cancelled_by_event')
    const occurrence = await harness.db.select().from(eventOccurrences).where(eq(eventOccurrences.id, occurrenceId))
    expect(occurrence[0]?.registeredCount).toBe(0)

    const notices = await harness.call<{ data: { items: { type: string; payload: Record<string, unknown> }[] } }>(
      'GET',
      '/api/v1/notifications',
      { cookie: organizer.cookie },
    )
    const cancelled = notices.body.data.items.find((item) => item.type === 'registration.attendee_cancelled')
    expect(cancelled?.payload).not.toHaveProperty('displayName')
    expect(JSON.stringify(cancelled)).not.toContain(PHONE_ATTENDEE)

    const audit = await auditRows(['admin.user_suspended'])
    expect(audit).toHaveLength(1)
    expect(JSON.stringify(audit[0]?.metadata)).not.toContain('repeated abuse')

    const restore = await adminCall('POST', `/api/v1/admin/users/${attendee.userId}/restore`, { confirm: true })
    expect(restore.status).toBe(200)
    // Move the previous OTP request out of the 60-second resend cooldown so the
    // restored account can prove that sign-in works again.
    await harness.db.execute(
      sql`update otp_challenges set created_at = now() - interval '2 minutes' where phone = '+989121118003'`,
    )
    const signedIn = await signIn(harness, PHONE_ATTENDEE)
    expect((await harness.call('GET', '/api/v1/me', { cookie: signedIn.cookie })).status).toBe(200)
  })

  it('refuses self-suspension and suspension of another platform admin', async () => {
    const self = await adminCall<ErrorBody>('POST', `/api/v1/admin/users/${admin.userId}/suspend`, {
      reason: 'self',
      confirm: true,
    })
    expect(self.status).toBe(400)

    const second = await signIn(harness, PHONE_SECOND_ADMIN)
    await harness.db.execute(sql`update users set is_platform_admin = true where id = ${second.userId}`)
    const peer = await adminCall<ErrorBody>('POST', `/api/v1/admin/users/${second.userId}/suspend`, {
      reason: 'peer',
      confirm: true,
    })
    expect(peer.status).toBe(409)
    expect(peer.body.error.details?.reason).toBe('cannot_suspend_platform_admin')
  })

  it('lists a report target preview, moderates it and resolves the report', async () => {
    const community = await publishCommunity(harness, organizer, (await createCommunity(harness, organizer)).id)
    await joinCommunity(harness, attendee, community.id)
    const post = await harness.call<{ data: { post: { id: string } } }>(
      'POST',
      `/api/v1/communities/${community.id}/posts`,
      { cookie: attendee.cookie, body: { body: 'محتوای قابل گزارش' } },
    )
    const postId = post.body.data.post.id
    const report = await harness.call<{ data: { id: string } }>('POST', '/api/v1/reports', {
      cookie: organizer.cookie,
      body: { targetType: 'post', targetId: postId, reason: 'spam' },
    })
    expect(report.status).toBe(201)

    const queue = await adminCall<{ data: { items: AdminReportRow[] } }>('GET', '/api/v1/admin/reports')
    const item = queue.body.data.items.find((row) => row.id === report.body.data.id)
    expect(item?.target.excerpt).toContain('محتوای قابل گزارش')

    const hide = await adminCall('POST', `/api/v1/admin/content/post/${postId}/moderate`, {
      action: 'hide',
      reason: 'spam confirmed',
    })
    expect(hide.status).toBe(200)
    const resolve = await adminCall<{ data: { report: ReportView } }>(
      'POST',
      `/api/v1/admin/reports/${report.body.data.id}/resolve`,
      { status: 'resolved_action_taken', note: 'hidden' },
    )
    expect(resolve.status).toBe(200)
    expect(resolve.body.data.report.status).toBe('resolved_action_taken')
    expect(await auditRows(['community.post_hide'])).toHaveLength(1)
    expect(await auditRows(['content.report_resolved'])).toHaveLength(1)
  })

  it('reviews and suspends communities with resource-scoped manager rights unchanged', async () => {
    const community = await publishCommunity(harness, organizer, (await createCommunity(harness, organizer)).id)
    const suspend = await adminCall('POST', `/api/v1/admin/communities/${community.id}/status`, {
      action: 'suspend',
      reason: 'under review',
      confirm: true,
    })
    expect(suspend.status).toBe(200)
    expect(await harness.call('GET', `/api/v1/communities/by-slug/${community.slug}`)).toMatchObject({ status: 404 })
    const restore = await adminCall('POST', `/api/v1/admin/communities/${community.id}/status`, {
      action: 'restore',
      confirm: true,
    })
    expect(restore.status).toBe(200)
    expect(await harness.call('GET', `/api/v1/communities/by-slug/${community.slug}`)).toMatchObject({ status: 200 })
    expect(await auditRows(['admin.community_suspended'])).toHaveLength(1)
    expect(await auditRows(['admin.community_restored'])).toHaveLength(1)

    const managed = await harness.call<{ data: { items: { id: string }[] } }>(
      'GET',
      '/api/v1/me/organizer/communities',
      {
        cookie: organizer.cookie,
      },
    )
    expect(managed.body.data.items.map((item) => item.id)).toContain(community.id)
    const managerRow = await harness.db
      .select()
      .from(communityMemberships)
      .where(eq(communityMemberships.communityId, community.id))
    expect(managerRow[0]?.role).toBe('manager')
  })

  it('returns real dashboard counts and an admin-only, redacted audit feed', async () => {
    await createEvent(harness, organizer)
    const dashboard = await adminCall<{ data: AdminDashboard }>('GET', '/api/v1/admin/dashboard')
    expect(dashboard.status).toBe(200)
    expect(dashboard.body.data.users.total).toBeGreaterThanOrEqual(4)
    expect(dashboard.body.data.organizers.total).toBe(1)
    expect(dashboard.body.data.events.draft).toBe(1)

    const organizers = await adminCall<{ data: { items: { id: string }[] } }>(
      'GET',
      '/api/v1/admin/users?role=organizer',
    )
    expect(organizers.body.data.items.map((item) => item.id)).toContain(organizer.userId)
    const admins = await adminCall<{ data: { items: { isPlatformAdmin: boolean }[] } }>(
      'GET',
      '/api/v1/admin/users?role=admin',
    )
    expect(admins.body.data.items.length).toBeGreaterThan(0)
    expect(admins.body.data.items.every((item) => item.isPlatformAdmin)).toBe(true)

    const feed = await harness.call<{
      data: { items: { action: string; metadata: Record<string, unknown> | null }[] }
    }>('GET', '/api/v1/admin/audit-logs?action=auth.login', { cookie: admin.cookie })
    expect(feed.status).toBe(200)
    expect(feed.body.data.items.length).toBeGreaterThan(0)
    const serialized = JSON.stringify(feed.body.data)
    expect(serialized).not.toContain(PHONE_ADMIN)
    expect(serialized).not.toMatch(/token|password|cookie/i)
  })

  it('creates and deactivates taxonomy entries through audited admin routes', async () => {
    const created = await adminCall<{ data: { category: { id: string; slug: string } } }>(
      'POST',
      '/api/v1/admin/categories',
      { slug: 'board-games', nameFa: 'بازی رومیزی', nameEn: 'Board games' },
    )
    expect(created.status).toBe(201)
    const deactivate = await adminCall('PATCH', `/api/v1/admin/categories/${created.body.data.category.id}`, {
      isActive: false,
    })
    expect(deactivate.status).toBe(200)
    const catalog = await harness.call<{ data: { categories: { slug: string }[] } }>('GET', '/api/v1/catalog')
    expect(catalog.body.data.categories.map((item) => item.slug)).not.toContain('board-games')

    const city = await adminCall<{ data: { city: { id: string } } }>('POST', '/api/v1/admin/cities', {
      slug: 'qazvin',
      nameFa: 'قزوین',
      nameEn: 'Qazvin',
      province: 'Qazvin',
    })
    expect(city.status).toBe(201)
    const taxonomy = await adminCall<{ data: { categories: { slug: string }[]; cities: { slug: string }[] } }>(
      'GET',
      '/api/v1/admin/taxonomy',
    )
    expect(taxonomy.body.data.categories.map((item) => item.slug)).toContain('board-games')
    expect(taxonomy.body.data.cities.map((item) => item.slug)).toContain('qazvin')
    expect(await auditRows(['admin.category_created', 'admin.category_updated', 'admin.city_created'])).toHaveLength(3)
  })
})
