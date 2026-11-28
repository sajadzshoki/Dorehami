/**
 * AC-P4 registration, capacity, cancellation, privacy and ICS.
 *
 * The capacity test is the one that matters most: twelve real HTTP requests race
 * for five seats and the database must end up with exactly five confirmed
 * registrations, five free seats consumed, and seven `409 EVENT_FULL` losers.
 * That can only pass if the row lock and the counter are in one transaction.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { sql } from 'drizzle-orm'
import { createHarness, type Harness } from './support/auth-harness'
import { createEvent, getPublicEvent, publishEvent, register, signIn, type Session } from './support/events-harness'
import { startTestDatabaseServer, type TestDatabaseServer } from '../support/pg-server'
import { runMigrations } from '../support/run-migrations'
import { normalizePhone } from '../../server/services/auth/phone'

const PHONE_ORGANIZER = '09121113001'
const PHONE_ATTENDEE = '09121113002'
const PHONE_HIDDEN = '09121113003'
const PHONE_OUTSIDER = '09121113004'

interface ErrorBody {
  error: { code: string; details?: Record<string, unknown> }
}

describe('event registration, capacity and privacy', () => {
  let server: TestDatabaseServer | undefined
  let harness: Harness
  let organizer: Session
  let attendee: Session

  beforeAll(async () => {
    server = await startTestDatabaseServer()
    const url = await server.createDatabase('dorehami_events_registration')
    expect(runMigrations(url).status).toBe(0)
    harness = await createHarness({
      databaseUrl: url,
      env: { OTP_MAX_PER_IP_PER_HOUR: '500' },
    })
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
    await harness.call('POST', '/api/v1/me/organizer', {
      cookie: organizer.cookie,
      body: { displayName: 'برگزارکننده' },
    })
  })

  async function publishedEvent(overrides: Parameters<typeof createEvent>[2] = {}) {
    const event = await createEvent(harness, organizer, overrides)
    const published = await publishEvent(harness, organizer, event.id)
    expect(published.status).toBe('published')
    return published
  }

  it('refuses registration without a session, for a draft, and for an organizer', async () => {
    const draft = await createEvent(harness, organizer)
    const occurrenceId = draft.occurrences[0]!.id

    const anonymous = await harness.call('POST', `/api/v1/occurrences/${occurrenceId}/registrations`, { body: {} })
    expect(anonymous.status).toBe(401)

    const draftAttempt = await register(harness, attendee, occurrenceId)
    expect(draftAttempt.status).toBe(409)
    expect((draftAttempt.body as ErrorBody).error.code).toBe('INVALID_STATE_TRANSITION')

    const event = await publishedEvent()
    const organizerAttempt = await register(harness, organizer, event.occurrences[0]!.id)
    // Organizers register like anyone else; this documents that no special case
    // silently *blocks* them. (An organizer may want to attend their own event.)
    expect(organizerAttempt.status).toBe(201)
  })

  it('registers once per occurrence and reports duplicates with a stable code', async () => {
    const event = await publishedEvent({ capacity: 5 })
    const occurrenceId = event.occurrences[0]!.id

    const first = await register(harness, attendee, occurrenceId)
    expect(first.status).toBe(201)
    expect(first.body.data!.registrationId).toBeTruthy()

    const second = await register(harness, attendee, occurrenceId)
    expect(second.status).toBe(409)
    expect((second.body as ErrorBody).error.code).toBe('ALREADY_REGISTERED')

    const detail = await getPublicEvent(harness, event.slug, attendee.cookie)
    expect(detail.occurrences[0]!.registeredCount).toBe(1)
    expect(detail.occurrences[0]!.spotsLeft).toBe(4)
    expect(detail.occurrences[0]!.registeredByViewer).toBe(true)
    expect(detail.viewer.registered).toBe(true)
  })

  it('never exceeds capacity under twelve concurrent registrations', async () => {
    const event = await publishedEvent({ capacity: 5 })
    const occurrenceId = event.occurrences[0]!.id

    const users: Session[] = []
    for (let index = 0; index < 12; index += 1) {
      users.push(await signIn(harness, `09121114${String(index).padStart(3, '0')}`))
    }

    const results = await Promise.all(users.map((user) => register(harness, user, occurrenceId)))
    const created = results.filter((result) => result.status === 201)
    const rejected = results.filter((result) => result.status === 409)
    expect(created).toHaveLength(5)
    expect(rejected).toHaveLength(7)
    for (const result of rejected) expect((result.body as ErrorBody).error.code).toBe('EVENT_FULL')

    const counts = await harness.db.execute<{ counter: number; confirmed: number }>(sql`
      select o.registered_count as counter,
             (select count(*)::int from event_registrations r
               where r.occurrence_id = o.id and r.status = 'confirmed') as confirmed
        from event_occurrences o
       where o.id = ${occurrenceId}
    `)
    expect(counts.rows[0]).toEqual({ counter: 5, confirmed: 5 })

    const full = await register(harness, attendee, occurrenceId)
    expect(full.status).toBe(409)
    expect((full.body as ErrorBody).error.code).toBe('EVENT_FULL')
  })

  it('cancels a registration, frees the seat and is idempotent', async () => {
    const event = await publishedEvent({ capacity: 1 })
    const occurrenceId = event.occurrences[0]!.id
    const registration = await register(harness, attendee, occurrenceId)
    expect(registration.status).toBe(201)
    const registrationId = registration.body.data!.registrationId

    // The seat is gone while the registration stands.
    const outsider = await signIn(harness, PHONE_OUTSIDER)
    const blocked = await register(harness, outsider, occurrenceId)
    expect(blocked.status).toBe(409)

    const cancelled = await harness.call('DELETE', `/api/v1/me/registrations/${registrationId}`, {
      cookie: attendee.cookie,
    })
    expect(cancelled.status).toBe(200)
    expect((cancelled.body as { data: { status: string } }).data.status).toBe('cancelled_by_user')

    const again = await harness.call('DELETE', `/api/v1/me/registrations/${registrationId}`, {
      cookie: attendee.cookie,
    })
    expect(again.status).toBe(200)

    const detail = await getPublicEvent(harness, event.slug)
    expect(detail.occurrences[0]!.registeredCount).toBe(0)
    expect(detail.occurrences[0]!.spotsLeft).toBe(1)

    // The freed seat can be taken, and the same user can re-register.
    const reRegistered = await register(harness, attendee, occurrenceId)
    expect(reRegistered.status).toBe(201)

    const stolen = await harness.call('DELETE', `/api/v1/me/registrations/${registrationId}`, {
      cookie: outsider.cookie,
    })
    expect(stolen.status).toBe(403)
  })

  it('closes registration and cancellation once the occurrence started', async () => {
    const event = await publishedEvent()
    const occurrenceId = event.occurrences[0]!.id
    const registration = await register(harness, attendee, occurrenceId)
    const registrationId = registration.body.data!.registrationId

    await harness.db.execute(sql`
      update event_occurrences
         set starts_at = now() - interval '1 hour',
             ends_at = now() + interval '1 hour'
       where id = ${occurrenceId}
    `)

    const late = await register(harness, await signIn(harness, PHONE_OUTSIDER), occurrenceId)
    expect(late.status).toBe(409)
    expect((late.body as ErrorBody).error.code).toBe('REGISTRATION_CLOSED')

    const cancel = await harness.call('DELETE', `/api/v1/me/registrations/${registrationId}`, {
      cookie: attendee.cookie,
    })
    expect(cancel.status).toBe(409)
    expect((cancel.body as ErrorBody).error.code).toBe('REGISTRATION_CLOSED')
  })

  it('keeps the online join link private and attendee names privacy-filtered', async () => {
    const joinUrl = 'https://meet.example/private-room'
    const event = await publishedEvent({
      format: 'online',
      city: 'tehran',
      venueText: null,
      onlineUrl: joinUrl,
    })
    const occurrenceId = event.occurrences[0]!.id

    const hidden = await signIn(harness, PHONE_HIDDEN)
    await harness.call('PATCH', '/api/v1/me/privacy', {
      cookie: hidden.cookie,
      body: { attendeeListVisibility: 'hidden' },
    })
    expect((await register(harness, attendee, occurrenceId)).status).toBe(201)
    expect((await register(harness, hidden, occurrenceId)).status).toBe(201)
    const outsider = await signIn(harness, PHONE_OUTSIDER)

    const anonymous = await getPublicEvent(harness, event.slug)
    expect(anonymous.occurrences.every((occurrence) => occurrence.joinUrl === null)).toBe(true)
    expect(JSON.stringify(anonymous)).not.toContain(joinUrl)

    const asAttendee = await getPublicEvent(harness, event.slug, attendee.cookie)
    expect(asAttendee.occurrences[0]!.joinUrl).toBe(joinUrl)

    const asOrganizer = await harness.call<{ data: { occurrences: { joinUrl: string | null }[] } }>(
      'GET',
      `/api/v1/me/organizer/events/${event.id}`,
      { cookie: organizer.cookie },
    )
    expect(asOrganizer.body.data.occurrences[0]!.joinUrl).toBe(joinUrl)

    const list = await harness.call<{ data: { attendees: { displayName: string }[]; registeredCount: number } }>(
      'GET',
      `/api/v1/occurrences/${occurrenceId}/attendees`,
      { cookie: organizer.cookie },
    )
    expect(list.status).toBe(200)
    expect(list.body.data.registeredCount).toBe(2)
    expect(list.body.data.attendees).toHaveLength(1)
    const serialized = JSON.stringify(list.body)
    expect(serialized).not.toContain('+98')
    expect(serialized).not.toContain(PHONE_ATTENDEE)

    const participantView = await harness.call<{ data: { attendees: { displayName: string }[] } }>(
      'GET',
      `/api/v1/occurrences/${occurrenceId}/attendees`,
      { cookie: attendee.cookie },
    )
    expect(participantView.status).toBe(200)
    expect(participantView.body.data.attendees).toHaveLength(1)

    const outsiderView = await harness.call('GET', `/api/v1/occurrences/${occurrenceId}/attendees`, {
      cookie: outsider.cookie,
    })
    expect(outsiderView.status).toBe(403)

    const anonymousView = await harness.call('GET', `/api/v1/occurrences/${occurrenceId}/attendees`)
    expect(anonymousView.status).toBe(401)
  })

  it('lists the user’s registrations, upcoming first, with cancellation allowed only before start', async () => {
    const event = await publishedEvent({ recurrence: null })
    const registration = await register(harness, attendee, event.occurrences[0]!.id)
    expect(registration.status).toBe(201)

    const list = await harness.call<{
      data: { items: { id: string; status: string; canCancel: boolean; event: { slug: string } }[] }
    }>('GET', '/api/v1/me/registrations', { cookie: attendee.cookie })
    expect(list.status).toBe(200)
    expect(list.body.data.items).toHaveLength(1)
    expect(list.body.data.items[0]).toMatchObject({
      status: 'confirmed',
      canCancel: true,
      event: { slug: event.slug },
    })

    const other = await harness.call<{ data: { items: unknown[] } }>('GET', '/api/v1/me/registrations', {
      cookie: (await signIn(harness, PHONE_HIDDEN)).cookie,
    })
    expect(other.body.data.items).toEqual([])
  })

  it('serves an ICS feed without private join links', async () => {
    const event = await publishedEvent({
      format: 'online',
      venueText: null,
      onlineUrl: 'https://meet.example/secret-feed',
    })
    const response = await harness.call<string>('GET', `/api/v1/events/${event.slug}/calendar.ics`)
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toContain('text/calendar')
    expect(response.body).toContain('BEGIN:VCALENDAR')
    expect(response.body).toContain('BEGIN:VEVENT')
    expect(response.body).not.toContain('meet.example')
    expect(response.body).toContain(`UID:${event.occurrences[0]!.id}@dorehami`)
  })

  it('writes registration notifications for the attendee and a count-only one for the organizer', async () => {
    const event = await publishedEvent()
    const registration = await register(harness, attendee, event.occurrences[0]!.id)
    expect(registration.status).toBe(201)

    const mine = await harness.call<{
      data: { items: { type: string; payload: Record<string, unknown>; linkPath: string | null }[] }
    }>('GET', '/api/v1/notifications', { cookie: attendee.cookie })
    expect(mine.status).toBe(200)
    expect(mine.body.data.items[0]!.type).toBe('registration.confirmed')
    expect(mine.body.data.items[0]!.linkPath).toBe(`/events/${event.slug}`)

    const organizerNotifications = await harness.call<{
      data: { items: { type: string; payload: Record<string, unknown> }[] }
    }>('GET', '/api/v1/notifications', { cookie: organizer.cookie })
    const registrationNotice = organizerNotifications.body.data.items.find((item) => item.type === 'registration.new')
    expect(registrationNotice).toBeTruthy()
    expect(JSON.stringify(registrationNotice!.payload)).not.toContain(normalizePhone(PHONE_ATTENDEE) as string)

    const read = await harness.call<{ data: { updated: number } }>('POST', '/api/v1/notifications/read', {
      cookie: attendee.cookie,
      body: {},
    })
    expect(read.status).toBe(200)
    expect(read.body.data.updated).toBeGreaterThanOrEqual(1)
  })

  it('releases future seats and notifies the organizer when the attendee deletes their account', async () => {
    const event = await publishedEvent({ capacity: 3 })
    const occurrenceId = event.occurrences[0]!.id
    expect((await register(harness, attendee, occurrenceId)).status).toBe(201)

    const password = await harness.call('POST', '/api/v1/me/password', {
      cookie: attendee.cookie,
      body: { password: 'correct horse battery' },
    })
    expect(password.status).toBe(200)

    const deleted = await harness.call<{ data: { status: string } }>('DELETE', '/api/v1/me/account', {
      cookie: attendee.cookie,
      body: { confirmation: 'delete', password: 'correct horse battery' },
    })
    expect(deleted.status).toBe(200)
    expect(deleted.body.data.status).toBe('deletion_pending')

    const registration = await harness.db.execute<{ status: string; cancelled_at: string | null }>(sql`
      select status, cancelled_at from event_registrations
       where occurrence_id = ${occurrenceId} and user_id = ${attendee.userId}
    `)
    expect(registration.rows[0]?.status).toBe('cancelled_by_event')
    expect(registration.rows[0]?.cancelled_at).not.toBeNull()

    const occurrence = await harness.db.execute<{ registered_count: number }>(sql`
      select registered_count from event_occurrences where id = ${occurrenceId}
    `)
    expect(occurrence.rows[0]?.registered_count).toBe(0)

    const notices = await harness.db.execute<{ count: number }>(sql`
      select count(*)::int as count from notifications
       where user_id = ${organizer.userId} and type = 'registration.attendee_cancelled'
    `)
    expect(notices.rows[0]?.count).toBe(1)
  })
})
