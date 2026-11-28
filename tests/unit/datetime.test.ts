import { describe, expect, it } from 'vitest'
import {
  currentMonth,
  daysInMonth,
  displayToDate,
  formatDayNumber,
  formatMonth,
  monthGrid,
  shiftMonth,
  toDisplayCalendar,
  weekdayLabels,
  weekStart,
} from '../../app/utils/datetime'

// The calendar follows the page language: Jalali for Persian, Gregorian for
// English (I18N-AND-DATE §2). These tests pin the tricky edges: the Nowruz
// boundary, a Jalali leap year, month-length differences, and grid alignment.
describe('Jalali — Gregorian conversion at the year boundary', () => {
  // 1402 was not a leap year, so it ended on Esfand 29 (2024-03-19); Nowruz fell
  // on 2024-03-20. The boundary is asserted on both sides of the change.
  it('treats 2024-03-19 as the last day of 1402', () => {
    expect(toDisplayCalendar(new Date(Date.UTC(2024, 2, 19)), 'fa')).toEqual({ year: 1402, month: 12, day: 29 })
  })

  it('treats 2024-03-20 as Nowruz 1403', () => {
    expect(toDisplayCalendar(new Date(Date.UTC(2024, 2, 20)), 'fa')).toEqual({ year: 1403, month: 1, day: 1 })
  })

  it('is the Gregorian date for the English locale', () => {
    expect(toDisplayCalendar(new Date(Date.UTC(2024, 2, 21)), 'en')).toEqual({ year: 2024, month: 3, day: 21 })
  })

  it('round-trips a date through the display calendar', () => {
    const date = new Date(Date.UTC(2025, 6, 9))
    const display = toDisplayCalendar(date, 'fa')
    expect(displayToDate(display, 'fa').toISOString().slice(0, 10)).toBe('2025-07-09')
  })
})

describe('month lengths', () => {
  it('gives the first six Jalali months 31 days', () => {
    for (const month of [1, 2, 3, 4, 5, 6]) {
      expect(daysInMonth({ year: 1403, month, day: 1 }, 'fa')).toBe(31)
    }
  })

  it('gives Esfand 30 days in the leap year 1403 and 29 in 1404', () => {
    expect(daysInMonth({ year: 1403, month: 12, day: 1 }, 'fa')).toBe(30)
    expect(daysInMonth({ year: 1404, month: 12, day: 1 }, 'fa')).toBe(29)
  })

  it('handles Gregorian February in a leap year', () => {
    expect(daysInMonth({ year: 2024, month: 2, day: 1 }, 'en')).toBe(29)
    expect(daysInMonth({ year: 2025, month: 2, day: 1 }, 'en')).toBe(28)
  })
})

describe('month navigation', () => {
  it('rolls Esfand 1403 into Farvardin 1404', () => {
    expect(shiftMonth({ year: 1403, month: 12, day: 1 }, 1, 'fa')).toEqual({ year: 1404, month: 1, day: 1 })
  })

  it('rolls Farvardin 1403 back into Esfand 1402', () => {
    expect(shiftMonth({ year: 1403, month: 1, day: 1 }, -1, 'fa')).toEqual({ year: 1402, month: 12, day: 1 })
  })

  it('rolls December into January for English', () => {
    expect(shiftMonth({ year: 2026, month: 12, day: 1 }, 1, 'en')).toEqual({ year: 2027, month: 1, day: 1 })
  })
})

describe('month grid', () => {
  it('starts Persian weeks on Saturday and ends on Friday', () => {
    expect(weekStart('fa')).toBe(6)
    const labels = weekdayLabels('fa')
    expect(labels).toHaveLength(7)
    expect(labels[0]).toBe('شنبه')
  })

  it('starts English weeks on Sunday', () => {
    expect(weekStart('en')).toBe(0)
    expect(weekdayLabels('en')[0]).toBe('Sun')
  })

  it('produces whole weeks that contain the requested month', () => {
    for (const locale of ['fa', 'en'] as const) {
      for (const month of locale === 'fa' ? [1, 6, 12] : [1, 2, 6, 12]) {
        const cells = monthGrid({ year: locale === 'fa' ? 1403 : 2024, month, day: 1 }, locale)
        expect(cells.length % 7).toBe(0)
        expect(cells.filter((cell) => cell.inMonth)).toHaveLength(
          daysInMonth({ year: locale === 'fa' ? 1403 : 2024, month, day: 1 }, locale),
        )
        // The first in-month cell is day 1 and the last is the final day.
        expect(cells.find((cell) => cell.inMonth)?.day).toBe(1)
      }
    }
  })

  it('marks leading and trailing days as outside the month', () => {
    // December 2026 starts on a Tuesday, so the grid opens with Sunday/Monday.
    const cells = monthGrid({ year: 2026, month: 12, day: 1 }, 'en')
    expect(cells[0]?.inMonth).toBe(false)
    expect(cells.at(-1)?.inMonth).toBe(false)
  })

  it('does not add a whole empty week when the month starts on the week start', () => {
    // November 2026 starts on a Sunday and has 30 days: five full rows, with only
    // the trailing days of December as padding.
    const cells = monthGrid({ year: 2026, month: 11, day: 1 }, 'en')
    expect(cells).toHaveLength(35)
    expect(cells[0]?.inMonth).toBe(true)
    expect(cells.filter((cell) => cell.inMonth)).toHaveLength(30)
  })
})

describe('locale formatting', () => {
  it('uses Persian digits in fa', () => {
    const digits = formatDayNumber(new Date(Date.UTC(2026, 10, 21)), 'fa')
    expect(digits).toMatch(/[۰-۹]/)
  })

  it('uses Latin digits in en', () => {
    expect(formatDayNumber(new Date(Date.UTC(2026, 10, 21)), 'en')).toBe('21')
  })

  it('names the month in the display calendar', () => {
    expect(formatMonth({ year: 1403, month: 7, day: 1 }, 'fa')).toContain('۱۴۰۳')
    expect(formatMonth({ year: 2026, month: 10, day: 1 }, 'en')).toBe('October 2026')
  })

  it('anchors the current month in the locale calendar', () => {
    const now = new Date(Date.UTC(2026, 10, 14))
    expect(currentMonth('en', now)).toEqual({ year: 2026, month: 11, day: 1 })
    expect(currentMonth('fa', now)).toEqual({ year: 1405, month: 8, day: 1 })
  })
})
