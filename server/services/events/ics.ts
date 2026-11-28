/**
 * iCalendar export (RFC 5545).
 *
 * The feed is public event data only: times in UTC (so every client renders them
 * in the viewer's zone correctly), the public page URL, and no attendee
 * information. One VEVENT per upcoming occurrence so a recurring series lands in
 * the calendar as individual sessions with stable UIDs.
 */
import type { EventDetail } from './types'

const CRLF = '\r\n'

function escapeText(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n')
}

/** RFC 5545 §3.1: fold lines at 75 octets without splitting a UTF-8 character. */
function fold(line: string): string {
  const encoder = new TextEncoder()
  if (encoder.encode(line).length <= 75) return line
  const chunks: string[] = []
  let current = ''
  for (const char of line) {
    if (encoder.encode(current + char).length > 74) {
      chunks.push(current)
      current = char
    } else {
      current += char
    }
  }
  chunks.push(current)
  return chunks.map((chunk, index) => (index === 0 ? chunk : ` ${chunk}`)).join(CRLF)
}

function utcStamp(date: Date): string {
  return date
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}Z$/, 'Z')
}

export function buildEventIcs(event: EventDetail, baseUrl: string, now: Date = new Date()): string {
  const url = `${baseUrl.replace(/\/$/, '')}/events/${event.slug}`
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Dorehami//Events//FA',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeText(event.title)}`,
  ]

  const location =
    event.format === 'online' ? 'آنلاین' : [event.venueText, event.city?.nameFa].filter(Boolean).join('، ')

  for (const occurrence of event.occurrences) {
    const startsAt = new Date(occurrence.startsAt)
    if (occurrence.status !== 'scheduled' || startsAt.getTime() <= now.getTime()) continue
    lines.push(
      'BEGIN:VEVENT',
      `UID:${occurrence.id}@dorehami`,
      `DTSTAMP:${utcStamp(now)}`,
      `DTSTART:${utcStamp(startsAt)}`,
      `DTEND:${utcStamp(new Date(occurrence.endsAt))}`,
      `SUMMARY:${escapeText(event.title)}`,
      `DESCRIPTION:${escapeText(event.summary)}`,
      `LOCATION:${escapeText(location ?? '')}`,
      `URL:${url}`,
      `STATUS:CONFIRMED`,
      `ORGANIZER;CN=${escapeText(event.organizer.displayName)}:mailto:noreply@dorehami.example`,
      // Clients that honour VALARM show a reminder one hour before the session.
      // Dorehami itself does not send a reminder push: calendar apps own that,
      // which works while the site is closed (docs/architecture/API-CONTRACTS).
      'BEGIN:VALARM',
      'TRIGGER:-PT60M',
      'ACTION:DISPLAY',
      `DESCRIPTION:${escapeText(event.title)}`,
      'END:VALARM',
      'X-DOREHAMI-REMINDER:PT60M',
      'END:VEVENT',
    )
  }

  if (!lines.includes('BEGIN:VEVENT')) {
    // A calendar with no upcoming sessions is still a valid (empty) feed.
    lines.push('X-DOREHAMI-NOTE:no-upcoming-occurrences')
  }

  lines.push('END:VCALENDAR')
  return `${lines.map(fold).join(CRLF)}${CRLF}`
}

export function icsFilename(slug: string): string {
  return `${slug}.ics`
}
