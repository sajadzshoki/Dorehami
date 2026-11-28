/**
 * Timezone arithmetic for scheduling (ADR-0009).
 *
 * Everything stored is a UTC instant. Everything a human types is a local wall
 * clock in the event's IANA zone. The two conversions that must be *exactly*
 * right are:
 *
 *  - wall clock → instant, including DST gaps (a local time that does not exist)
 *    and folds (a local time that happens twice);
 *  - instant → local date, used for date filters and for "which day is this
 *    event on" in the event's own zone.
 *
 * `Intl.DateTimeFormat` is the only timezone database used, so there is no
 * dependency and no server-local-time assumption anywhere in the module.
 */

export const DEFAULT_TIMEZONE = 'Asia/Tehran'

const DAY_MS = 24 * 60 * 60 * 1000

export interface WallClock {
  year: number
  month: number
  day: number
  hour: number
  minute: number
}

const formatterCache = new Map<string, Intl.DateTimeFormat>()

function formatter(timeZone: string): Intl.DateTimeFormat {
  let cached = formatterCache.get(timeZone)
  if (!cached) {
    cached = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })
    formatterCache.set(timeZone, cached)
  }
  return cached
}

/** True when `value` is an IANA zone this runtime knows (invalid names throw). */
export function isValidTimeZone(value: string): boolean {
  try {
    formatter(value).format(new Date())
    return true
  } catch {
    return false
  }
}

/** Local wall clock of an instant in `timeZone`. */
export function wallClockOf(instant: Date, timeZone: string): WallClock & { second: number } {
  const parts = formatter(timeZone).formatToParts(instant)
  const pick = (type: Intl.DateTimeFormatPartTypes): number =>
    Number(parts.find((part) => part.type === type)?.value ?? '0')
  return {
    year: pick('year'),
    // `Intl` months are 1-based; the rest of this module is too.
    month: pick('month'),
    day: pick('day'),
    hour: pick('hour'),
    minute: pick('minute'),
    second: pick('second'),
  }
}

/** `YYYY-MM-DD` of an instant in a zone (the event's date, not the server's). */
export function dateInZone(instant: Date, timeZone: string): string {
  const wall = wallClockOf(instant, timeZone)
  return `${String(wall.year).padStart(4, '0')}-${String(wall.month).padStart(2, '0')}-${String(wall.day).padStart(2, '0')}`
}

/** Milliseconds of a wall-clock reading interpreted as if it were UTC. */
function wallMs(wall: WallClock): number {
  return Date.UTC(wall.year, wall.month - 1, wall.day, wall.hour, wall.minute, 0, 0)
}

/** Zone offset (ms) in effect at a given instant: local − UTC. */
function offsetAt(instantMs: number, timeZone: string): number {
  return wallMs(wallClockOf(new Date(instantMs), timeZone)) - instantMs
}

/**
 * Convert a local wall clock in `timeZone` to a UTC instant.
 *
 * Gap (spring forward): a nonexistent local time is shifted forward to the first
 * valid instant, i.e. 02:30 in a 02:00→03:00 gap becomes 03:30 local.
 * Fold (fall back): an ambiguous local time resolves to the **earlier** instant,
 * which is the first of the two real occurrences (ADR-0007).
 */
export function instantFromWallClock(wall: WallClock, timeZone: string): Date {
  const target = wallMs(wall)
  const offsetBefore = offsetAt(target - DAY_MS, timeZone)
  const offsetAfter = offsetAt(target + DAY_MS, timeZone)

  const candidates = [target - offsetBefore, target - offsetAfter].filter(
    (candidate) => wallMs(wallClockOf(new Date(candidate), timeZone)) === target,
  )
  if (candidates.length > 0) return new Date(Math.min(...candidates))

  // No candidate maps back to the requested wall time → DST gap. Using the
  // pre-transition offset lands on the first instant after the gap.
  return new Date(target - offsetBefore)
}

export function addDays(date: { year: number; month: number; day: number }, days: number) {
  const shifted = new Date(Date.UTC(date.year, date.month - 1, date.day + days))
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
  }
}

export function addMonths(
  date: { year: number; month: number; day: number },
  months: number,
): { year: number; month: number; day: number } | null {
  const total = date.year * 12 + (date.month - 1) + months
  const year = Math.floor(total / 12)
  const month = (total % 12) + 1
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate()
  // RFC-5545 monthly semantics: a 31st-of-month rule simply has no occurrence
  // in a 30-day month, rather than sliding to the 1st.
  if (date.day > daysInMonth) return null
  return { year, month, day: date.day }
}

export function weekdayOf(date: { year: number; month: number; day: number }): number {
  return new Date(Date.UTC(date.year, date.month - 1, date.day)).getUTCDay()
}

export function isoDate(date: { year: number; month: number; day: number }): string {
  return `${String(date.year).padStart(4, '0')}-${String(date.month).padStart(2, '0')}-${String(date.day).padStart(2, '0')}`
}

export function parseIsoDate(value: string): { year: number; month: number; day: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  if (month < 1 || month > 12 || day < 1 || day > 31) return null
  const probe = new Date(Date.UTC(year, month - 1, day))
  if (probe.getUTCMonth() !== month - 1 || probe.getUTCDate() !== day) return null
  return { year, month, day }
}

/** Midnight at the start of a local date, as an instant. */
export function startOfLocalDate(date: { year: number; month: number; day: number }, timeZone: string): Date {
  return instantFromWallClock({ ...date, hour: 0, minute: 0 }, timeZone)
}

/** The last millisecond of a local date. */
export function endOfLocalDate(date: { year: number; month: number; day: number }, timeZone: string): Date {
  return new Date(startOfLocalDate(addDays(date, 1), timeZone).getTime() - 1)
}

export function addMinutes(instant: Date, minutes: number): Date {
  return new Date(instant.getTime() + minutes * 60_000)
}
