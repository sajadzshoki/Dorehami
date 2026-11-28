/** AC-P4 ICS export: valid structure, UTC stamps, no private join URL. */
import { describe, expect, it } from 'vitest'
import { buildEventIcs } from '../../server/services/events/ics'
import type { EventDetail } from '../../server/services/events/types'

const event: EventDetail = {
  id: 'e1',
  slug: 'rooftop-tea',
  title: 'چای روی بام, با موسیقی',
  summary: 'یک عصر آرام',
  format: 'online',
  city: null,
  categories: ['music'],
  organizer: { slug: 'org', displayName: 'سازمان' },
  community: null,
  timezone: 'Asia/Tehran',
  contentLocale: 'fa',
  nextOccurrence: null,
  upcomingOccurrences: 1,
  publishedAt: '2026-11-01T00:00:00.000Z',
  description: 'توضیح',
  venueText: null,
  occurrences: [
    {
      id: 'o1',
      startsAt: '2026-12-01T06:30:00.000Z',
      endsAt: '2026-12-01T08:00:00.000Z',
      capacity: 10,
      registeredCount: 2,
      spotsLeft: 8,
      status: 'scheduled',
      revision: 1,
      individuallyEdited: false,
      cancelledAt: null,
      cancellationReason: null,
      joinUrl: 'https://meet.example/secret',
      registeredByViewer: false,
      registrationId: null,
    },
  ],
  status: 'published',
  viewer: { authenticated: false, registered: false, canRegister: false, reason: 'authentication_required' },
}

describe('iCalendar export', () => {
  const ics = buildEventIcs(event, 'https://dorehami.example', new Date('2026-11-28T00:00:00Z'))

  it('is a CRLF calendar with a VEVENT per scheduled occurrence', () => {
    expect(ics.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true)
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true)
    expect(ics).toContain('BEGIN:VEVENT\r\n')
    expect(ics).toContain('UID:o1@dorehami')
    expect(ics).toContain('DTSTART:20261201T063000Z')
    expect(ics).toContain('URL:https://dorehami.example/events/rooftop-tea')
  })

  it('includes a one-hour display reminder in each session', () => {
    expect(ics).toContain('BEGIN:VALARM\r\nTRIGGER:-PT60M\r\nACTION:DISPLAY')
    expect(ics).toContain('X-DOREHAMI-REMINDER:PT60M')
  })

  it('escapes text and never includes the join URL', () => {
    expect(ics).toContain('SUMMARY:چای روی بام\\, با موسیقی')
    expect(ics).not.toContain('meet.example')
  })

  it('omits past and cancelled occurrences', () => {
    const later = buildEventIcs(event, 'https://dorehami.example', new Date('2027-01-01T00:00:00Z'))
    expect(later).not.toContain('BEGIN:VEVENT')
  })
})
