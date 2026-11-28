// Locale-aware dates. The **calendar** follows the page language — Jalali for
// Persian, Gregorian for English (I18N-AND-DATE §2) — while month arithmetic is
// done in the calendar that is being displayed. Mixing the two is the classic
// source of off-by-one month grids, so this module keeps them separate:
//
//   * `jalali-js` (MIT) owns Jalali conversion and month lengths;
//   * `Intl` owns the wording, weekday names, and the locale's digit set.
//
// Rendering numbers through `Intl` gives Persian digits in `fa` for free.
import { toJalaali, toGregorian, jalaaliMonthLength } from 'jalaali-js'

export type LocaleCode = 'fa' | 'en'

const INTL_LOCALE: Record<LocaleCode, string> = { fa: 'fa-IR', en: 'en-US' }
const CALENDAR: Record<LocaleCode, string> = { fa: 'persian', en: 'gregory' }

/** A calendar date in the calendar that is being displayed. */
export interface CalendarDate {
  year: number
  /** 1-based month. */
  month: number
  day: number
}

export function formatDate(
  value: string | number | Date,
  locale: LocaleCode,
  options: Intl.DateTimeFormatOptions = { dateStyle: 'medium' },
): string {
  return new Intl.DateTimeFormat(INTL_LOCALE[locale], { calendar: CALENDAR[locale], ...options }).format(
    new Date(value),
  )
}

export function formatNumber(value: number, locale: LocaleCode): string {
  return new Intl.NumberFormat(INTL_LOCALE[locale]).format(value)
}

/** Persian week starts on Saturday, the English one on Sunday (I18N-AND-DATE §2). */
export function weekStart(locale: LocaleCode): 0 | 6 {
  return locale === 'fa' ? 6 : 0
}

/** Month name for a display-calendar month, e.g. `مهر ۱۴۰۳` or `October 2024`. */
export function formatMonth(display: CalendarDate, locale: LocaleCode): string {
  return new Intl.DateTimeFormat(INTL_LOCALE[locale], {
    calendar: CALENDAR[locale],
    month: 'long',
    year: 'numeric',
  }).format(displayToDate(display, locale))
}

/** Day number in the locale's calendar and digit set (Persian digits in `fa`). */
export function formatDayNumber(date: Date, locale: LocaleCode): string {
  return new Intl.DateTimeFormat(INTL_LOCALE[locale], {
    calendar: CALENDAR[locale],
    day: 'numeric',
  }).format(date)
}

/** 1-based month and day in the display calendar for a UTC instant. */
export function toDisplayCalendar(date: Date, locale: LocaleCode): CalendarDate {
  if (locale === 'fa') {
    const { jy, jm, jd } = toJalaali(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate())
    return { year: jy, month: jm, day: jd }
  }
  return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate() }
}

/** The UTC instant of 00:00 for a date in the given locale's display calendar. */
export function displayToDate(display: CalendarDate, locale: LocaleCode = 'en'): Date {
  if (locale === 'fa') {
    const { gy, gm, gd } = toGregorian(display.year, display.month, display.day)
    return new Date(Date.UTC(gy, gm - 1, gd))
  }
  return new Date(Date.UTC(display.year, display.month - 1, display.day))
}

/** Number of days in a display-calendar month. */
export function daysInMonth(display: CalendarDate, locale: LocaleCode): number {
  if (locale === 'fa') return jalaaliMonthLength(display.year, display.month)
  return new Date(Date.UTC(display.year, display.month, 0)).getUTCDate()
}

/** The display calendar for "this month", in the given locale. */
export function currentMonth(locale: LocaleCode, now: Date = new Date()): CalendarDate {
  const today = toDisplayCalendar(now, locale)
  return { year: today.year, month: today.month, day: 1 }
}

export function shiftMonth(display: CalendarDate, delta: number, locale: LocaleCode): CalendarDate {
  if (locale === 'fa') {
    let year = display.year
    let month = display.month + delta
    while (month > 12) {
      month -= 12
      year += 1
    }
    while (month < 1) {
      month += 12
      year -= 1
    }
    return { year, month, day: 1 }
  }
  const shifted = new Date(Date.UTC(display.year, display.month - 1 + delta, 1))
  return { year: shifted.getUTCFullYear(), month: shifted.getUTCMonth() + 1, day: 1 }
}

/** Weekday index (0=Sunday) for the first day of a display month. */
function firstWeekday(display: CalendarDate, locale: LocaleCode): number {
  if (locale === 'fa') {
    const { gy, gm, gd } = toGregorian(display.year, display.month, 1)
    return new Date(Date.UTC(gy, gm - 1, gd)).getUTCDay()
  }
  return new Date(Date.UTC(display.year, display.month - 1, 1)).getUTCDay()
}

/** Seven column headings for a month grid, starting on the locale's week start. */
export function weekdayLabels(locale: LocaleCode): string[] {
  const start = weekStart(locale)
  const sunday = new Date(Date.UTC(2024, 0, 7)) // a Sunday
  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(sunday)
    date.setUTCDate(sunday.getUTCDate() + ((index + start) % 7))
    return new Intl.DateTimeFormat(INTL_LOCALE[locale], {
      calendar: CALENDAR[locale],
      weekday: 'short',
    }).format(date)
  })
}

export interface MonthCell {
  /** UTC instant of midnight on that display date. */
  date: Date
  /** Day number in the display calendar (raw; format with `Intl` for digits). */
  day: number
  inMonth: boolean
  /** `YYYY-MM-DD` in the Gregorian calendar, for stable keys. */
  iso: string
}

/**
 * A complete month grid: whole weeks only, starting on the locale's first
 * weekday. Persian grids are 6 rows (Sat–Fri), English grids are computed from
 * the real month so they never pad a whole empty week.
 */
export function monthGrid(display: CalendarDate, locale: LocaleCode): MonthCell[] {
  const cells: MonthCell[] = []
  const start = weekStart(locale)
  const leading = (firstWeekday(display, locale) - start + 7) % 7
  const total = daysInMonth(display, locale)
  const rows = Math.ceil((leading + total) / 7)

  for (let index = 0; index < rows * 7; index += 1) {
    const dayOffset = index - leading + 1
    let cell: CalendarDate
    let inMonth = true
    if (dayOffset < 1) {
      const previous = shiftMonth(display, -1, locale)
      cell = { ...previous, day: daysInMonth(previous, locale) + dayOffset }
      inMonth = false
    } else if (dayOffset > total) {
      cell = { ...shiftMonth(display, 1, locale), day: dayOffset - total }
      inMonth = false
    } else {
      cell = { year: display.year, month: display.month, day: dayOffset }
    }
    const date = displayToDate(cell, locale)
    cells.push({ date, day: cell.day, inMonth, iso: date.toISOString().slice(0, 10) })
  }
  return cells
}

/* ---------------------------------------------------------------------------
 * Event-facing helpers
 *
 * Event times are stored in UTC and displayed in the event's timezone (default
 * Asia/Tehran — I18N-AND-DATE §2). Persian pages show Jalali dates and Persian
 * digits; English pages show Gregorian dates and Latin digits. Both go through
 * `Intl`, so there is exactly one conversion path in the app.
 * ------------------------------------------------------------------------- */

export const EVENT_TIME_ZONE = 'Asia/Tehran'

export interface EventDateParts {
  /** Weekday name, e.g. `جمعه` / `Friday`. */
  weekday: string
  /** Day number in the locale calendar and digits, e.g. `۹` / `9`. */
  day: string
  /** Month name, e.g. `آذر` / `December`. */
  month: string
  /** Full year in the locale calendar and digits. */
  year: string
  /** Clock time, e.g. `۱۹:۰۰` / `7:00 PM`. */
  time: string
  /** Inclusive-from day index for grouping: `YYYY-MM-DD` in the event timezone. */
  dayKey: string
}

const partsOf = (
  date: Date,
  locale: LocaleCode,
  options: Intl.DateTimeFormatOptions,
  timeZone: string = EVENT_TIME_ZONE,
) =>
  new Intl.DateTimeFormat(INTL_LOCALE[locale], {
    calendar: CALENDAR[locale],
    timeZone,
    ...options,
  }).format(date)

/**
 * Event date parts in the event's **own** zone (ADR-0009). The default is the
 * product timezone for legacy call sites, but every Phase 4 surface passes the
 * event's `timezone` so a 10:00 session in another zone is never shown as 10:00
 * Tehran time.
 */
export function formatEventDate(
  value: string | Date,
  locale: LocaleCode,
  timeZone: string = EVENT_TIME_ZONE,
): EventDateParts {
  const date = new Date(value)
  const zone = timeZone || EVENT_TIME_ZONE
  // `en-CA` produces YYYY-MM-DD; the key must use the same zone as the display.
  const dayKey = new Intl.DateTimeFormat('en-CA', {
    timeZone: zone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date)

  return {
    weekday: partsOf(date, locale, { weekday: 'long' }, zone),
    day: partsOf(date, locale, { day: 'numeric' }, zone),
    month: partsOf(date, locale, { month: 'long' }, zone),
    year: partsOf(date, locale, { year: 'numeric' }, zone),
    time: partsOf(date, locale, { hour: 'numeric', minute: '2-digit' }, zone),
    dayKey,
  }
}

/** `۲ روز دیگر` / `in 2 days`, or `امروز` / `today` when it is the same day. */
export function relativeDayLabel(
  value: string | Date,
  locale: LocaleCode,
  t: (key: string, named?: Record<string, unknown>) => string,
  now: Date = new Date(),
  timeZone: string = EVENT_TIME_ZONE,
): string {
  const dayKey = (date: Date) =>
    new Intl.DateTimeFormat('en-CA', {
      timeZone: timeZone || EVENT_TIME_ZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(date)
  const startOfDay = (date: Date) => Date.parse(`${dayKey(date)}T00:00:00Z`)
  const days = Math.round((startOfDay(new Date(value)) - startOfDay(now)) / 86_400_000)
  if (days === 0) return t('datetime.today')
  if (days === 1) return t('datetime.tomorrow')
  if (days === -1) return t('datetime.yesterday')
  return days > 0
    ? t('datetime.inDays', { count: formatNumber(days, locale) })
    : t('datetime.daysAgo', { count: formatNumber(-days, locale) })
}

/** Compact duration label, e.g. `۲ ساعت` / `2 hr`. */
export function durationLabel(
  minutes: number,
  locale: LocaleCode,
  t: (key: string, named?: Record<string, unknown>) => string,
): string {
  if (minutes < 60) return t('datetime.minutes', { count: formatNumber(minutes, locale) })
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  const hoursLabel = t('datetime.hours', { count: formatNumber(hours, locale) })
  return rest === 0 ? hoursLabel : `${hoursLabel} ${t('datetime.minutes', { count: formatNumber(rest, locale) })}`
}

/**
 * Capacity phrasing shared by cards and the booking panel, so the two can never
 * disagree. It takes the translator rather than importing i18n, which keeps this
 * module usable from tests and from the server.
 */
export function capacityLabel(
  registered: number,
  capacity: number,
  locale: LocaleCode,
  t: (key: string, named?: Record<string, unknown>) => string,
): string {
  return t('event.spotsOf', {
    registered: formatNumber(registered, locale),
    capacity: formatNumber(capacity, locale),
  })
}

/** Localized human name for an IANA zone (`Asia/Tehran` → «وقت تهران»). */
export function timeZoneLabel(timeZone: string, locale: LocaleCode): string {
  try {
    const parts = new Intl.DateTimeFormat(locale === 'fa' ? 'fa-IR' : 'en-US', {
      timeZone,
      timeZoneName: 'long',
    }).formatToParts(new Date())
    return parts.find((part) => part.type === 'timeZoneName')?.value ?? timeZone
  } catch {
    return timeZone
  }
}
