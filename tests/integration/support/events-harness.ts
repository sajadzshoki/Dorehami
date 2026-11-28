/**
 * Shared helpers for the Phase 4 integration suites.
 *

 * Everything here goes through the public API with a real session cookie: no
 * test inserts an event or a registration directly. The only direct SQL in the
 * suites is clock manipulation (moving an occurrence into the past) and the
 * deliberate privacy/trust fixtures that no API exposes.
 */
import { expect } from 'vitest'
import { cookieHeader, type Harness } from './auth-harness'
import { normalizePhone } from '../../../server/services/auth/phone'
import type { EventDetail, OrganizerEvent } from '../../../server/services/events/types'

export interface Session {
  cookie: string
  userId: string
  token: string
}

export async function signIn(harness: Harness, phone: string): Promise<Session> {
  const request = await harness.call('POST', '/api/v1/auth/otp/request', { body: { phone } })
  expect(request.status).toBe(202)
  const code = harness.lastCode(normalizePhone(phone) as string)
  expect(code).toMatch(/^\d{6}$/)
  const verify = await harness.call<{ data: { user: { id: string } } }>('POST', '/api/v1/auth/otp/verify', {
    body: { phone, code },
  })
  expect(verify.status).toBe(200)
  const token = verify.cookies['dorehami_session']
  expect(token).toBeTruthy()
  return {
    cookie: cookieHeader({ dorehami_session: token }),
    userId: verify.body.data.user.id,
    token: token as string,
  }
}

export async function activateOrganizer(
  harness: Harness,
  session: Session,
  displayName = 'سازمان‌دهنده آزمون',
): Promise<void> {
  const response = await harness.call('POST', '/api/v1/me/organizer', {
    cookie: session.cookie,
    body: { displayName },
  })
  expect(response.status).toBe(201)
}

export function futureIso(days = 7, hour = 10): string {
  const date = new Date(Date.now() + days * 24 * 60 * 60 * 1000)
  date.setUTCHours(hour - 3, 30, 0, 0) // 10:00 Tehran (UTC+03:30)
  return date.toISOString()
}

export interface EventOverrides {
  title?: string
  description?: string
  format?: 'in_person' | 'online' | 'hybrid'
  city?: string | null
  venueText?: string | null
  onlineUrl?: string | null
  capacity?: number
  categories?: string[]
  startAt?: string
  durationMinutes?: number
  recurrence?: {
    frequency: 'daily' | 'weekly' | 'monthly'
    interval: number
    weekdays?: number[]
    count?: number
    until?: string
  } | null
  timezone?: string
  slug?: string
  contentLocale?: 'fa' | 'en'
}

export async function createEvent(
  harness: Harness,
  session: Session,
  overrides: EventOverrides = {},
): Promise<OrganizerEvent> {
  const body = {
    title: 'رویداد آزمایشی',
    description: 'توضیح کافی برای یک رویداد آزمایشی معتبر.',
    format: 'in_person',
    city: 'tehran',
    venueText: 'خیابان آزمایش، پلاک ۱',
    capacity: 10,
    categories: ['outdoors'],
    startAt: futureIso(),
    durationMinutes: 90,
    ...overrides,
  }
  const response = await harness.call<{ data: OrganizerEvent }>('POST', '/api/v1/me/organizer/events', {
    cookie: session.cookie,
    body,
  })
  expect(response.status).toBe(201)
  return response.body.data
}

export async function publishEvent(harness: Harness, session: Session, eventId: string): Promise<OrganizerEvent> {
  const response = await harness.call<{ data: OrganizerEvent }>(
    'POST',
    `/api/v1/me/organizer/events/${eventId}/publish`,
    { cookie: session.cookie, body: {} },
  )
  expect(response.status).toBe(200)
  return response.body.data
}

export async function getPublicEvent(harness: Harness, slug: string, cookie?: string): Promise<EventDetail> {
  const response = await harness.call<{ data: EventDetail }>('GET', `/api/v1/events/${slug}`, cookie ? { cookie } : {})
  expect(response.status).toBe(200)
  return response.body.data
}

export async function register(
  harness: Harness,
  session: Session,
  occurrenceId: string,
): Promise<{ status: number; body: { data?: { registrationId: string }; error?: { code: string } } }> {
  return harness.call('POST', `/api/v1/occurrences/${occurrenceId}/registrations`, {
    cookie: session.cookie,
    body: {},
  })
}
