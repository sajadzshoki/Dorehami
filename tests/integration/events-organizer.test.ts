/**
 * AC-P4 discovery, organizer permissions, event updates and recurring series.
 *
 * The recurring block is the highest-risk part of the phase: cancelling one
 * occurrence must leave the series and every other occurrence alone, a series
 * rule change must not move an occurrence that has registrations, and a material
 * change must reach exactly the confirmed registrants of that event.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { sql } from 'drizzle-orm'
import { createHarness, type Harness } from './support/auth-harness'
import {
  activateOrganizer,
  createEvent,
  futureIso,
  getPublicEvent,
  publishEvent,
  register,
  signIn,
  type Session,
} from './support/events-harness'
import { startTestDatabaseServer, type TestDatabaseServer } from '../support/pg-server'
import { runMigrations } from '../support/run-migrations'
import { dateInZone } from '../../server/services/events/time'
import type { EventSummary, OrganizerEvent } from '../../server/services/events/types'

const PHONE_ORGANIZER = '09121115001'
const PHONE_OTHER = '09121115002'
const PHONE_ATTENDEE = '09121115003'

interface ErrorBody {
  error: { code: string; details?: Record<string, unknown> }
}
interface DiscoveryBody {
  data: { items: EventSummary[]; total: number; hasMore: boolean }
}
interface NotificationsBody {
  data: { items: { type: string; payload: Record<string, unknown> }[] }
}

describe('event discovery, updates and recurring series', () => {
  let server: TestDatabaseServer | undefined
  let harness: Harness
  let organizer: Session
  let attendee: Session

  beforeAll(async () => {
    server = await startTestDatabaseServer()
    const url = await server.createDatabase('dorehami_events_organizer')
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
      event_registrations, event_occurrences, event_series, event_categories, events,
      organizer_profiles, notifications, otp_challenges, sessions, rate_limits,
      user_interests, user_profiles, audit_logs, users cascade`)
    harness.sms.reset()
    organizer = await signIn(harness, PHONE_ORGANIZER)
    attendee = await signIn(harness, PHONE_ATTENDEE)
    await activateOrganizer(harness, organizer)
  })

  async function published(overrides: Parameters<typeof createEvent>[2] = {}): Promise<OrganizerEvent> {
    const event = await createEvent(harness, organizer, overrides)
    await publishEvent(harness, organizer, event.id)
    return event
  }

  async function notifications(session: Session): Promise<NotificationsBody['data']['items']> {
    const response = await harness.call<NotificationsBody>('GET', '/api/v1/notifications', { cookie: session.cookie })
    expect(response.status).toBe(200)
    return response.body.data.items
  }

  /* ------------------------------------------------------------- discovery */

  it('searches Persian text through canonical forms and filters by taxonomy', async () => {
    const first = await published({ title: 'کوه‌نوردی صبح', categories: ['outdoors'], startAt: futureIso(7) })
    await published({
      title: 'Rooftop Jazz',
      description: 'An evening of live jazz on a roof, in English.',
      categories: ['music'],
      format: 'online',
      city: 'tehran',
      venueText: null,
      onlineUrl: 'https://meet.example/jazz',
      startAt: futureIso(8),
      contentLocale: 'en',
    })
    const third = await published({
      title: 'کارگاه سفال',
      description: 'یک کارگاه عملی سفالگری برای هنرجویان.',
      categories: ['craft'],
      city: 'isfahan',
      startAt: futureIso(9),
    })

    // Arabic kaf + Arabic yeh must match the Persian spelling. A ZWNJ compound
    // is indexed with a space, so the spaced query finds it too.
    for (const query of ['كوه', 'کوه', 'کوه نوردی']) {
      const response = await harness.call<DiscoveryBody>('GET', `/api/v1/events?q=${encodeURIComponent(query)}`)
      expect(response.status).toBe(200)
      expect(response.body.data.items.map((item) => item.slug)).toEqual([first.slug])
    }

    const music = await harness.call<DiscoveryBody>('GET', '/api/v1/events?category=music')
    expect(music.body.data.items).toHaveLength(1)
    expect(music.body.data.items[0]!.categories).toEqual(['music'])

    const cityFilter = await harness.call<DiscoveryBody>('GET', '/api/v1/events?city=isfahan')
    expect(cityFilter.body.data.items.map((item) => item.slug)).toEqual([third.slug])

    const formatFilter = await harness.call<DiscoveryBody>('GET', '/api/v1/events?format=online')
    expect(formatFilter.body.data.items).toHaveLength(1)
    expect(formatFilter.body.data.items[0]!.format).toBe('online')

    // Date window is interpreted in the requested timezone.
    const day = dateInZone(new Date(futureIso(8)), 'Asia/Tehran')
    const ranged = await harness.call<DiscoveryBody>(
      'GET',
      `/api/v1/events?from=${day}&to=${day}&timezone=Asia%2FTehran`,
    )
    expect(ranged.body.data.items).toHaveLength(1)
    expect(ranged.body.data.items[0]!.title).toBe('Rooftop Jazz')

    const paged = await harness.call<DiscoveryBody>('GET', '/api/v1/events?pageSize=1&page=1')
    expect(paged.body.data).toMatchObject({ total: 3, hasMore: true, pageSize: 1 })

    const badDate = await harness.call<ErrorBody>('GET', '/api/v1/events?from=2026-02-30')
    expect(badDate.status).toBe(400)
    expect(badDate.body.error.code).toBe('VALIDATION_FAILED')
  })

  it('hides drafts from discovery and keeps a cancelled event reachable', async () => {
    const draft = await createEvent(harness, organizer, { title: 'پیش‌نویس پنهان' })
    const all = await harness.call<DiscoveryBody>('GET', '/api/v1/events')
    expect(all.body.data.items).toHaveLength(0)
    const draftDetail = await harness.call('GET', `/api/v1/events/${draft.slug}`)
    expect(draftDetail.status).toBe(404)

    const event = await published()
    const cancelled = await harness.call<{ data: { event: OrganizerEvent } }>(
      'POST',
      `/api/v1/me/organizer/events/${event.id}/cancel`,
      { cookie: organizer.cookie, body: { reason: 'باران شدید' } },
    )
    expect(cancelled.status).toBe(200)

    const detail = await harness.call<{ data: { status: string } }>('GET', `/api/v1/events/${event.slug}`)
    expect(detail.status).toBe(200)
    expect(detail.body.data.status).toBe('cancelled')

    const after = await harness.call<DiscoveryBody>('GET', '/api/v1/events')
    expect(after.body.data.items).toHaveLength(0)
  })

  /* --------------------------------------------------------- authorization */

  it('authorizes every management route against the loaded event', async () => {
    const event = await published()
    const outsider = await signIn(harness, PHONE_OTHER)

    expect(
      (await harness.call('GET', `/api/v1/me/organizer/events/${event.id}`, { cookie: outsider.cookie })).status,
    ).toBe(403)
    expect(
      (
        await harness.call('PATCH', `/api/v1/me/organizer/events/${event.id}`, {
          cookie: outsider.cookie,
          body: { title: 'دزدیده شده' },
        })
      ).status,
    ).toBe(403)
    expect(
      (
        await harness.call('POST', `/api/v1/me/organizer/events/${event.id}/publish`, {
          cookie: outsider.cookie,
          body: {},
        })
      ).status,
    ).toBe(403)
    expect(
      (
        await harness.call('POST', '/api/v1/me/organizer/events', {
          cookie: outsider.cookie,
          body: {},
        })
      ).status,
    ).toBe(403)

    const anonymous = await harness.call('POST', '/api/v1/me/organizer/events', { body: {} })
    expect(anonymous.status).toBe(401)
  })

  it('rejects invalid event shapes with field-level errors', async () => {
    const response = await harness.call<ErrorBody>('POST', '/api/v1/me/organizer/events', {
      cookie: organizer.cookie,
      body: { title: 'x', format: 'in_person', categories: [] },
    })
    expect(response.status).toBe(400)
    expect(response.body.error.code).toBe('VALIDATION_FAILED')

    const onlineWithoutLink = await harness.call<ErrorBody>('POST', '/api/v1/me/organizer/events', {
      cookie: organizer.cookie,
      body: {
        title: 'رویداد آنلاین',
        description: 'توضیح کافی برای رویداد آنلاین.',
        format: 'online',
        capacity: 5,
        categories: ['music'],
        startAt: futureIso(),
        durationMinutes: 60,
        timezone: 'Asia/Tehran',
        contentLocale: 'fa',
      },
    })
    expect(onlineWithoutLink.status).toBe(400)
    expect((onlineWithoutLink.body.error.details as { fields: Record<string, string> }).fields.onlineUrl).toBe(
      'required',
    )
  })

  it('rejects a plain-http join link', async () => {
    const response = await harness.call<ErrorBody>('POST', '/api/v1/me/organizer/events', {
      cookie: organizer.cookie,
      body: {
        title: 'رویداد آنلاین ناامن',
        description: 'توضیح کافی برای رویداد آنلاین ناامن.',
        format: 'online',
        onlineUrl: 'http://meet.example/room',
        capacity: 5,
        categories: ['music'],
        startAt: futureIso(),
        durationMinutes: 60,
        timezone: 'Asia/Tehran',
        contentLocale: 'fa',
      },
    })
    expect(response.status).toBe(400)
    expect((response.body.error.details as { fields: Record<string, string> }).fields.onlineUrl).toBe('invalid_url')
  })

  /* ------------------------------------------------------ material changes */

  it('notifies confirmed registrants of material edits but not of free edits', async () => {
    const event = await published({ capacity: 10 })
    const occurrenceId = event.occurrences[0]!.id
    expect((await register(harness, attendee, occurrenceId)).status).toBe(201)

    const free = await harness.call('PATCH', `/api/v1/me/organizer/events/${event.id}`, {
      cookie: organizer.cookie,
      body: { title: 'رویداد با نام تازه', description: 'توضیح تازه و کافی برای همان رویداد.' },
    })
    expect(free.status).toBe(200)
    expect(await notifications(attendee)).toHaveLength(1) // only registration.confirmed

    const material = await harness.call('PATCH', `/api/v1/me/organizer/events/${event.id}`, {
      cookie: organizer.cookie,
      body: { venueText: 'مکان تازه، سالن اصلی' },
    })
    expect(material.status).toBe(200)

    const items = await notifications(attendee)
    const change = items.find((item) => item.type === 'event.material_change')
    expect(change).toBeTruthy()
    expect(JSON.stringify(change!.payload)).toContain('venueText')
    expect(JSON.stringify(change!.payload)).toContain('مکان تازه')
    expect(change!.payload).toMatchObject({ eventId: event.id })

    // The attendee still holds the registration; a venue change never strands them.
    const detail = await getPublicEvent(harness, event.slug, attendee.cookie)
    expect(detail.occurrences[0]!.registeredByViewer).toBe(true)
    expect(detail.venueText).toBe('مکان تازه، سالن اصلی')

    const organizerNotice = (await notifications(organizer)).find((item) => item.type === 'event.material_change')
    expect(organizerNotice).toBeUndefined()
  })

  it('keeps the join URL out of the change notification payload', async () => {
    const event = await published({
      format: 'online',
      venueText: null,
      onlineUrl: 'https://meet.example/old',
    })
    expect((await register(harness, attendee, event.occurrences[0]!.id)).status).toBe(201)

    const updated = await harness.call('PATCH', `/api/v1/me/organizer/events/${event.id}`, {
      cookie: organizer.cookie,
      body: { onlineUrl: 'https://meet.example/new' },
    })
    expect(updated.status).toBe(200)

    const change = (await notifications(attendee)).find((item) => item.type === 'event.material_change')
    expect(change).toBeTruthy()
    expect(JSON.stringify(change!.payload)).not.toContain('meet.example')
    expect(JSON.stringify(change!.payload)).toContain('onlineUrl')

    const detail = await getPublicEvent(harness, event.slug, attendee.cookie)
    expect(detail.occurrences[0]!.joinUrl).toBe('https://meet.example/new')
  })

  /* --------------------------------------------------------- occurrence ops */

  it('edits one occurrence with optimistic concurrency and refuses a capacity cut below registrations', async () => {
    const event = await published({ capacity: 2 })
    const occurrence = event.occurrences[0]!
    expect((await register(harness, attendee, occurrence.id)).status).toBe(201)
    expect((await register(harness, await signIn(harness, PHONE_OTHER), occurrence.id)).status).toBe(201)

    const moved = await harness.call<{ data: OrganizerEvent }>(
      'PATCH',
      `/api/v1/me/organizer/events/${event.id}/occurrences/${occurrence.id}`,
      { cookie: organizer.cookie, body: { startsAt: futureIso(10), revision: occurrence.revision } },
    )
    expect(moved.status).toBe(200)
    const movedOccurrence = moved.body.data.occurrences.find((item) => item.id === occurrence.id)!
    expect(movedOccurrence.revision).toBe(occurrence.revision + 1)
    expect(movedOccurrence.individuallyEdited).toBe(true)
    expect(movedOccurrence.registeredCount).toBe(2)

    const notified = (await notifications(attendee)).find(
      (item) => item.type === 'event.material_change' && JSON.stringify(item.payload).includes('startsAt'),
    )
    expect(notified).toBeTruthy()

    const stale = await harness.call<ErrorBody>(
      'PATCH',
      `/api/v1/me/organizer/events/${event.id}/occurrences/${occurrence.id}`,
      { cookie: organizer.cookie, body: { capacity: 2, revision: occurrence.revision } },
    )
    expect(stale.status).toBe(409)
    expect(stale.body.error.code).toBe('REVISION_CONFLICT')

    const below = await harness.call<ErrorBody>(
      'PATCH',
      `/api/v1/me/organizer/events/${event.id}/occurrences/${occurrence.id}`,
      { cookie: organizer.cookie, body: { capacity: 1, revision: occurrence.revision + 1 } },
    )
    expect(below.status).toBe(409)
    expect(below.body.error.code).toBe('CAPACITY_BELOW_REGISTRATIONS')
  })

  it('cancels one occurrence without cancelling the series or other sessions', async () => {
    const event = await published({
      capacity: 5,
      recurrence: { frequency: 'daily', interval: 1, count: 3 },
    })
    expect(event.occurrences).toHaveLength(3)
    const target = event.occurrences[1]!
    expect((await register(harness, attendee, target.id)).status).toBe(201)

    const cancelled = await harness.call<{ data: { event: OrganizerEvent; notifiedUsers: number } }>(
      'POST',
      `/api/v1/me/organizer/events/${event.id}/occurrences/${target.id}/cancel`,
      { cookie: organizer.cookie, body: { reason: 'تغییر برنامه' } },
    )
    expect(cancelled.status).toBe(200)
    expect(cancelled.body.data.notifiedUsers).toBe(1)

    const refreshed = cancelled.body.data.event
    expect(refreshed.status).toBe('published')
    expect(refreshed.occurrences).toHaveLength(3)
    expect(refreshed.occurrences.filter((item) => item.status === 'scheduled')).toHaveLength(2)
    const cancelledOccurrence = refreshed.occurrences.find((item) => item.id === target.id)!
    expect(cancelledOccurrence.status).toBe('cancelled')
    expect(cancelledOccurrence.registeredCount).toBe(0)
    expect(cancelledOccurrence.cancellationReason).toBe('تغییر برنامه')

    const rows = await harness.db.execute<{ status: string }>(
      sql`select status from event_registrations where occurrence_id = ${target.id}`,
    )
    expect(rows.rows[0]!.status).toBe('cancelled_by_event')

    const notice = (await notifications(attendee)).find((item) => item.type === 'occurrence.cancelled')
    expect(notice).toBeTruthy()

    const attempt = await register(harness, attendee, target.id)
    expect(attempt.status).toBe(409)

    const detail = await getPublicEvent(harness, event.slug)
    expect(detail.occurrences).toHaveLength(3)
  })

  it('regenerates a series while pinning registered and individually edited occurrences', async () => {
    const event = await published({
      capacity: 5,
      recurrence: { frequency: 'daily', interval: 1, count: 5 },
    })
    expect(event.occurrences).toHaveLength(5)
    const pinned = event.occurrences[2]!
    expect((await register(harness, attendee, pinned.id)).status).toBe(201)

    const updated = await harness.call<{ data: OrganizerEvent }>(
      'PUT',
      `/api/v1/me/organizer/events/${event.id}/series`,
      {
        cookie: organizer.cookie,
        body: { rule: { frequency: 'weekly', interval: 1, weekdays: [6], count: 3 } },
      },
    )
    expect(updated.status).toBe(200)
    const result = updated.body.data
    expect(result.series!.rule.frequency).toBe('weekly')

    const stillThere = result.occurrences.find((item) => item.id === pinned.id)
    expect(stillThere).toBeTruthy()
    expect(stillThere!.registeredCount).toBe(1)
    expect(stillThere!.status).toBe('scheduled')

    const scheduled = result.occurrences.filter((item) => item.status === 'scheduled')
    expect(scheduled.length).toBeGreaterThanOrEqual(3)
    // Unregistered daily occurrences were replaced by the weekly rule.
    for (const occurrence of scheduled) {
      if (occurrence.id === pinned.id) continue
      expect(new Date(occurrence.startsAt).getUTCDay()).toBe(6)
    }

    const nonRecurring = await published()
    const failed = await harness.call<ErrorBody>('PUT', `/api/v1/me/organizer/events/${nonRecurring.id}/series`, {
      cookie: organizer.cookie,
      body: { rule: { frequency: 'daily', interval: 1, count: 2 } },
    })
    expect(failed.status).toBe(404)
  })

  it('sends a new organizer through review and lets only an admin publish', async () => {
    await harness.db.execute(sql`update organizer_profiles set trust_level = 'new' where user_id = ${organizer.userId}`)
    const event = await createEvent(harness, organizer)
    const submitted = await harness.call<{ data: OrganizerEvent }>(
      'POST',
      `/api/v1/me/organizer/events/${event.id}/publish`,
      { cookie: organizer.cookie, body: {} },
    )
    expect(submitted.status).toBe(200)
    expect(submitted.body.data.status).toBe('pending_review')

    expect((await harness.call('GET', `/api/v1/events/${event.slug}`)).status).toBe(404)
    expect((await harness.call<DiscoveryBody>('GET', '/api/v1/events')).body.data.items).toHaveLength(0)

    const nonAdmin = await harness.call('POST', `/api/v1/admin/events/${event.id}/review`, {
      cookie: organizer.cookie,
      body: { decision: 'approve' },
    })
    expect(nonAdmin.status).toBe(403)

    await harness.db.execute(sql`update users set is_platform_admin = true where id = ${organizer.userId}`)
    const approved = await harness.call<{ data: OrganizerEvent }>('POST', `/api/v1/admin/events/${event.id}/review`, {
      cookie: organizer.cookie,
      body: { decision: 'approve' },
    })
    expect(approved.status).toBe(200)
    expect(approved.body.data.status).toBe('published')
    expect((await harness.call('GET', `/api/v1/events/${event.slug}`)).status).toBe(200)
    expect((await harness.call<DiscoveryBody>('GET', '/api/v1/events')).body.data.items).toHaveLength(1)
  })

  it('serves the public organizer page and hides a suspended organizer', async () => {
    const event = await published()
    const page = await harness.call<{ data: { organizer: { slug: string }; events: EventSummary[] } }>(
      'GET',
      `/api/v1/organizers/${event.organizer.slug}`,
    )
    expect(page.status).toBe(200)
    expect(page.body.data.organizer.slug).toBe(event.organizer.slug)
    expect(page.body.data.events.map((item) => item.slug)).toContain(event.slug)

    await harness.db.execute(
      sql`update organizer_profiles set suspended_at = now() where user_id = ${organizer.userId}`,
    )
    const hidden = await harness.call('GET', `/api/v1/organizers/${event.organizer.slug}`)
    expect(hidden.status).toBe(404)
  })

  it('removes a deleted organizer’s public identity and slug', async () => {
    const event = await published()
    const oldSlug = event.organizer.slug
    expect((await harness.call('GET', `/api/v1/organizers/${oldSlug}`)).status).toBe(200)

    expect(
      (
        await harness.call('POST', '/api/v1/me/password', {
          cookie: organizer.cookie,
          body: { password: 'correct horse battery' },
        })
      ).status,
    ).toBe(200)
    const deleted = await harness.call('DELETE', '/api/v1/me/account', {
      cookie: organizer.cookie,
      body: { confirmation: 'delete', password: 'correct horse battery' },
    })
    expect(deleted.status).toBe(200)

    const rows = await harness.db.execute<{
      display_name: string
      bio: string | null
      page_slug: string
      suspended_at: string | null
    }>(
      sql`select display_name, bio, page_slug, suspended_at from organizer_profiles where user_id = ${organizer.userId}`,
    )
    expect(rows.rows[0]?.display_name).toBe('')
    expect(rows.rows[0]?.bio).toBeNull()
    expect(rows.rows[0]?.page_slug).toMatch(/^deleted-/)
    expect(rows.rows[0]?.suspended_at).not.toBeNull()
    expect((await harness.call('GET', `/api/v1/organizers/${oldSlug}`)).status).toBe(404)
  })
})
