/**
 * Phase 6: notification centre, preferences, read state, push subscription
 * lifecycle, provider failure/retry and privacy.
 *
 * The browser cannot be driven here, so the provider is the documented test
 * double. What is real: HTTP routes, sessions, PostgreSQL rows, the outbox, the
 * retry transitions and the exact JSON that would reach a push service.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { and, eq, sql } from 'drizzle-orm'
import { createHarness, type Harness } from './support/auth-harness'
import { createEvent, publishEvent, register, signIn, type Session } from './support/events-harness'
import { startTestDatabaseServer, type TestDatabaseServer } from '../support/pg-server'
import { runMigrations } from '../support/run-migrations'
import { notificationPreferences, pushDeliveries, pushSubscriptions } from '../../db/schema'
import { processPushQueue } from '../../server/services/push/dispatch'
import { resetPushProviderCache, setPushProviderForTests } from '../../server/services/push/provider'
import type { PushMessage, PushResult, PushTarget } from '../../server/services/push/types'

const PHONE_ORGANIZER = '09121115001'
const PHONE_ATTENDEE = '09121115002'
const PHONE_OTHER = '09121115003'
const ENDPOINT = 'https://fcm.googleapis.com/fcm/send/abc123'
const VAPID = {
  VAPID_PUBLIC_KEY: 'B'.repeat(87),
  VAPID_PRIVATE_KEY: 'a'.repeat(43),
  VAPID_SUBJECT: 'mailto:ops@dorehami.example',
}

interface ErrorBody {
  error: { code: string; details?: Record<string, unknown> }
}

interface NotificationItem {
  id: string
  type: string
  payload: Record<string, unknown> | null
  linkPath: string | null
  readAt: string | null
}

describe('notifications and push', () => {
  let server: TestDatabaseServer | undefined
  let harness: Harness
  let organizer: Session
  let attendee: Session
  const delivered: { target: PushTarget; message: PushMessage }[] = []
  let result: PushResult = { status: 'sent', statusCode: 201 }

  beforeAll(async () => {
    server = await startTestDatabaseServer()
    const url = await server.createDatabase('dorehami_notifications_push')
    expect(runMigrations(url).status).toBe(0)
    harness = await createHarness({
      databaseUrl: url,
      env: { OTP_MAX_PER_IP_PER_HOUR: '500', ...VAPID },
    })
  }, 180_000)

  afterAll(async () => {
    setPushProviderForTests(null)
    await harness?.close()
    await server?.stop()
  }, 60_000)

  beforeEach(async () => {
    await harness.db.execute(sql`truncate table
      system_settings,
      event_registrations, event_occurrences, event_series, event_categories, events,
      organizer_profiles, notifications, notification_preferences, push_deliveries,
      push_subscriptions, otp_challenges, sessions, rate_limits, user_interests,
      user_profiles, audit_logs, users cascade`)
    harness.sms.reset()
    delivered.length = 0
    result = { status: 'sent', statusCode: 201 }
    resetPushProviderCache()
    setPushProviderForTests({
      async send(target, message) {
        delivered.push({ target, message })
        return result
      },
    })
    organizer = await signIn(harness, PHONE_ORGANIZER)
    attendee = await signIn(harness, PHONE_ATTENDEE)
    await harness.call('POST', '/api/v1/me/organizer', {
      cookie: organizer.cookie,
      body: { displayName: 'برگزارکننده' },
    })
  })

  async function publishedEvent() {
    const event = await createEvent(harness, organizer)
    const published = await publishEvent(harness, organizer, event.id)
    expect(published.status).toBe('published')
    return published
  }

  async function subscribe(cookie: string, endpoint = ENDPOINT) {
    return harness.call('POST', '/api/v1/push/subscriptions', {
      cookie,
      body: {
        endpoint,
        keys: { p256dh: `p256dh-${'x'.repeat(40)}`, auth: `auth-${'y'.repeat(20)}` },
      },
    })
  }

  it('generates an in-app notification, exposes unread count and marks it read', async () => {
    const event = await publishedEvent()
    const registered = await register(harness, attendee, event.occurrences[0]!.id)
    expect(registered.status).toBe(201)

    const list = await harness.call<{ data: { items: NotificationItem[]; unreadCount: number } }>(
      'GET',
      '/api/v1/notifications',
      { cookie: attendee.cookie },
    )
    expect(list.status).toBe(200)
    expect(list.body.data.unreadCount).toBe(1)
    const item = list.body.data.items.find((row) => row.type === 'registration.confirmed')
    expect(item).toBeTruthy()
    expect(item!.payload).toMatchObject({ eventId: event.id, eventTitle: event.title })
    expect(item!.linkPath).toBe(`/events/${event.slug}`)
    expect(item!.readAt).toBeNull()

    const count = await harness.call<{ data: { unreadCount: number } }>('GET', '/api/v1/notifications/unread-count', {
      cookie: attendee.cookie,
    })
    expect(count.body.data.unreadCount).toBe(1)

    const read = await harness.call<{ data: { updated: number } }>('POST', '/api/v1/notifications/read', {
      cookie: attendee.cookie,
      body: { ids: [item!.id] },
    })
    expect(read.status).toBe(200)
    expect(read.body.data.updated).toBe(1)

    const after = await harness.call<{ data: { unreadCount: number; items: NotificationItem[] } }>(
      'GET',
      '/api/v1/notifications',
      { cookie: attendee.cookie },
    )
    expect(after.body.data.unreadCount).toBe(0)
    expect(after.body.data.items.find((row) => row.id === item!.id)!.readAt).not.toBeNull()

    // Read is idempotent and cannot cross accounts.
    const again = await harness.call<{ data: { updated: number } }>('POST', '/api/v1/notifications/read', {
      cookie: attendee.cookie,
      body: { ids: [item!.id] },
    })
    expect(again.body.data.updated).toBe(0)
    const foreign = await harness.call('POST', '/api/v1/notifications/read', {
      cookie: organizer.cookie,
      body: { ids: [item!.id] },
    })
    expect(foreign.status).toBe(200)
    expect((foreign.body as { data: { updated: number } }).data.updated).toBe(0)
  })

  it('returns every preference with defaults and validates updates', async () => {
    const defaults = await harness.call<{ data: { preferences: { type: string; push: boolean }[] } }>(
      'GET',
      '/api/v1/me/notification-preferences',
      { cookie: attendee.cookie },
    )
    expect(defaults.status).toBe(200)
    expect(defaults.body.data.preferences).toHaveLength(18)
    expect(defaults.body.data.preferences.map((row) => row.type)).toEqual(
      expect.arrayContaining(['organizer.verification_decided', 'organizer.suspended', 'event.unpublished']),
    )
    expect(defaults.body.data.preferences.every((row) => row.push)).toBe(true)

    const updated = await harness.call<{ data: { preferences: { type: string; push: boolean }[] } }>(
      'PUT',
      '/api/v1/me/notification-preferences',
      {
        cookie: attendee.cookie,
        body: { preferences: [{ type: 'message.received', push: false }] },
      },
    )
    expect(updated.status).toBe(200)
    expect(updated.body.data.preferences).toHaveLength(18)
    expect(updated.body.data.preferences.find((row) => row.type === 'message.received')!.push).toBe(false)

    const persisted = await harness.call<{ data: { preferences: { type: string; push: boolean }[] } }>(
      'GET',
      '/api/v1/me/notification-preferences',
      { cookie: attendee.cookie },
    )
    expect(persisted.body.data.preferences.find((row) => row.type === 'message.received')!.push).toBe(false)

    const unknown = await harness.call('PUT', '/api/v1/me/notification-preferences', {
      cookie: attendee.cookie,
      body: { preferences: [{ type: 'not.a.type', push: false }] },
    })
    expect(unknown.status).toBe(400)
    expect((unknown.body as ErrorBody).error.code).toBe('VALIDATION_FAILED')

    const duplicate = await harness.call('PUT', '/api/v1/me/notification-preferences', {
      cookie: attendee.cookie,
      body: {
        preferences: [
          { type: 'message.received', push: false },
          { type: 'message.received', push: true },
        ],
      },
    })
    expect(duplicate.status).toBe(400)

    const anonymous = await harness.call('GET', '/api/v1/me/notification-preferences')
    expect(anonymous.status).toBe(401)
  })

  it('registers a subscription, never returns its keys and enforces ownership', async () => {
    const config = await harness.call<{ data: { enabled: boolean; publicKey: string | null } }>(
      'GET',
      '/api/v1/push/config',
    )
    expect(config.status).toBe(200)
    expect(config.body.data.enabled).toBe(true)
    expect(config.body.data.publicKey).toBe(VAPID.VAPID_PUBLIC_KEY)

    const created = await subscribe(attendee.cookie)
    expect(created.status).toBe(201)
    const again = await subscribe(attendee.cookie)
    expect(again.status).toBe(200)

    const list = await harness.call<{ data: { items: Record<string, unknown>[] } }>(
      'GET',
      '/api/v1/push/subscriptions',
      { cookie: attendee.cookie },
    )
    expect(list.status).toBe(200)
    expect(list.body.data.items).toHaveLength(1)
    expect(list.body.data.items[0]).toMatchObject({ endpoint: ENDPOINT, status: 'active' })
    expect(JSON.stringify(list.body)).not.toContain('p256dh')
    expect(JSON.stringify(list.body)).not.toContain('auth')

    const other = await signIn(harness, PHONE_OTHER)
    const stolen = await subscribe(other.cookie)
    expect(stolen.status).toBe(409)
    expect((stolen.body as ErrorBody).error.details).toMatchObject({ reason: 'endpoint_taken' })

    const revoked = await harness.call<{ data: { revoked: number } }>(
      'DELETE',
      `/api/v1/push/subscriptions?endpoint=${encodeURIComponent(ENDPOINT)}`,
      { cookie: attendee.cookie },
    )
    expect(revoked.status).toBe(200)
    expect(revoked.body.data.revoked).toBe(1)
    const rows = await harness.db
      .select({ status: pushSubscriptions.status })
      .from(pushSubscriptions)
      .where(eq(pushSubscriptions.endpoint, ENDPOINT))
    expect(rows[0]!.status).toBe('revoked')
  })

  it('revokes a browser subscription when the account is deleted', async () => {
    expect((await subscribe(attendee.cookie)).status).toBe(201)
    expect(
      (
        await harness.call('POST', '/api/v1/me/password', {
          cookie: attendee.cookie,
          body: { password: 'correct horse battery' },
        })
      ).status,
    ).toBe(200)
    const deleted = await harness.call('DELETE', '/api/v1/me/account', {
      cookie: attendee.cookie,
      body: { confirmation: 'delete', password: 'correct horse battery' },
    })
    expect(deleted.status).toBe(200)
    const rows = await harness.db
      .select({ status: pushSubscriptions.status })
      .from(pushSubscriptions)
      .where(eq(pushSubscriptions.userId, attendee.userId))
    expect(rows[0]?.status).toBe('revoked')
  })

  it('queues, delivers and records provider-confirmed push without private content', async () => {
    expect((await subscribe(attendee.cookie)).status).toBe(201)
    const event = await publishedEvent()
    expect((await register(harness, attendee, event.occurrences[0]!.id)).status).toBe(201)

    const queued = await harness.db
      .select({ status: pushDeliveries.status, attempts: pushDeliveries.attempts })
      .from(pushDeliveries)
    expect(queued).toHaveLength(1)
    expect(queued[0]).toEqual({ status: 'pending', attempts: 0 })

    const summary = await processPushQueue(harness.db, { now: new Date() })
    expect(summary).toMatchObject({ processed: 1, sent: 1, failed: 0, exhausted: 0 })
    expect(delivered).toHaveLength(1)
    expect(delivered[0]!.target.endpoint).toBe(ENDPOINT)
    expect(delivered[0]!.message.url).toBe(`/events/${event.slug}`)
    expect(delivered[0]!.message.body).toContain(event.title)
    expect(delivered[0]!.message.body).not.toContain(PHONE_ATTENDEE)

    const after = await harness.db.select().from(pushDeliveries)
    expect(after[0]!.status).toBe('sent')
    expect(after[0]!.attempts).toBe(1)
    expect(after[0]!.lastStatus).toBe(201)
    expect(after[0]!.sentAt).not.toBeNull()
    const subscription = await harness.db.select().from(pushSubscriptions)
    expect(subscription[0]!.lastSuccessAt).not.toBeNull()
    expect(subscription[0]!.failureCount).toBe(0)
  })

  it('honours a per-type push preference at queue time', async () => {
    expect((await subscribe(attendee.cookie)).status).toBe(201)
    await harness.call('PUT', '/api/v1/me/notification-preferences', {
      cookie: attendee.cookie,
      body: { preferences: [{ type: 'registration.confirmed', push: false }] },
    })
    const event = await publishedEvent()
    expect((await register(harness, attendee, event.occurrences[0]!.id)).status).toBe(201)

    const deliveries = await harness.db.select().from(pushDeliveries)
    expect(deliveries).toHaveLength(0)
    const summary = await processPushQueue(harness.db, { now: new Date() })
    expect(summary.processed).toBe(0)
  })

  it('retries transient failures with backoff and exhausts after the configured limit', async () => {
    expect((await subscribe(attendee.cookie)).status).toBe(201)
    const event = await publishedEvent()
    expect((await register(harness, attendee, event.occurrences[0]!.id)).status).toBe(201)
    result = { status: 'failed', statusCode: 500 }
    const now = new Date()

    const first = await processPushQueue(harness.db, { now })
    expect(first).toMatchObject({ processed: 1, failed: 1, sent: 0 })
    let rows = await harness.db.select().from(pushDeliveries)
    expect(rows[0]!.status).toBe('pending')
    expect(rows[0]!.attempts).toBe(1)
    expect(rows[0]!.nextAttemptAt.getTime()).toBe(now.getTime() + 60_000)
    expect(rows[0]!.lastError).toBe('http_500')

    const tooSoon = await processPushQueue(harness.db, { now: new Date(now.getTime() + 30_000) })
    expect(tooSoon.processed).toBe(0)

    const second = await processPushQueue(harness.db, { now: new Date(now.getTime() + 61_000) })
    expect(second.failed).toBe(1)
    rows = await harness.db.select().from(pushDeliveries)
    expect(rows[0]!.attempts).toBe(2)
    expect(rows[0]!.nextAttemptAt.getTime()).toBe(now.getTime() + 61_000 + 300_000)

    const third = await processPushQueue(harness.db, { now: new Date(now.getTime() + 400_000) })
    expect(third.exhausted).toBe(1)
    rows = await harness.db.select().from(pushDeliveries)
    expect(rows[0]!.status).toBe('exhausted')
    expect(rows[0]!.attempts).toBe(3)
    expect(rows[0]!.sentAt).toBeNull()

    const subscriptions = await harness.db.select().from(pushSubscriptions)
    expect(subscriptions[0]!.failureCount).toBe(3)
  })

  it('revokes a subscription on 404/410 and stops queueing to it', async () => {
    expect((await subscribe(attendee.cookie)).status).toBe(201)
    const event = await publishedEvent()
    expect((await register(harness, attendee, event.occurrences[0]!.id)).status).toBe(201)
    result = { status: 'gone', statusCode: 410 }

    const summary = await processPushQueue(harness.db, { now: new Date() })
    expect(summary.exhausted).toBe(1)
    const rows = await harness.db.select().from(pushDeliveries)
    expect(rows[0]!.status).toBe('exhausted')
    expect(rows[0]!.lastError).toBe('gone')
    const subscriptions = await harness.db.select().from(pushSubscriptions)
    expect(subscriptions[0]!.status).toBe('revoked')
    expect(subscriptions[0]!.revokedAt).not.toBeNull()

    // A later notification must not create a delivery for a revoked endpoint.
    const secondEvent = await publishedEvent()
    expect((await register(harness, attendee, secondEvent.occurrences[0]!.id)).status).toBe(201)
    const active = await harness.db.select().from(pushDeliveries).where(eq(pushDeliveries.status, 'pending'))
    expect(active).toHaveLength(0)
  })

  it('skips a delivery queued before the preference was turned off', async () => {
    expect((await subscribe(attendee.cookie)).status).toBe(201)
    const event = await publishedEvent()
    expect((await register(harness, attendee, event.occurrences[0]!.id)).status).toBe(201)
    await harness.call('PUT', '/api/v1/me/notification-preferences', {
      cookie: attendee.cookie,
      body: { preferences: [{ type: 'registration.confirmed', push: false }] },
    })

    const summary = await processPushQueue(harness.db, { now: new Date() })
    expect(summary.skipped).toBe(1)
    expect(delivered).toHaveLength(0)
    const rows = await harness.db
      .select()
      .from(pushDeliveries)
      .where(and(eq(pushDeliveries.status, 'exhausted'), eq(pushDeliveries.lastError, 'preference_disabled')))
    expect(rows).toHaveLength(1)
    const prefs = await harness.db.select().from(notificationPreferences)
    expect(prefs).toHaveLength(1)
  })
})
