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
