/**
 * AC-P4 recurring-event tests: expansion rules, DST behaviour, and the hard cap.
 */
import { describe, expect, it } from 'vitest'
import {
  MAX_OCCURRENCES_PER_SERIES,
  expandLocalDates,
  expandSeries,
  materializationHorizon,
  validateRule,
} from '../../server/services/events/recurrence'
import type { RecurrenceRule } from '../../db/schema'

const anchor = new Date('2026-11-28T06:30:00Z') // 10:00 in Tehran

function slots(rule: RecurrenceRule, timezone = 'Asia/Tehran', start = anchor, durationMinutes = 90) {
  return expandSeries({ rule, anchorAt: start, timezone, durationMinutes }, materializationHorizon(start))
}

describe('recurrence expansion', () => {
  it('expands a daily rule with count and keeps the local time', () => {
    const result = slots({ frequency: 'daily', interval: 1, count: 3 })
    expect(result.map((slot) => slot.startsAt.toISOString())).toEqual([
      '2026-11-28T06:30:00.000Z',
      '2026-11-29T06:30:00.000Z',
      '2026-11-30T06:30:00.000Z',
    ])
    expect(result[0]!.endsAt.toISOString()).toBe('2026-11-28T08:00:00.000Z')
  })

  it('expands a weekly rule on the selected weekdays, every other week', () => {
    const start = new Date('2026-11-28T06:30:00Z') // Saturday
    const dates = expandLocalDates(
      { frequency: 'weekly', interval: 2, weekdays: [6, 0], count: 4 },
      { year: 2026, month: 11, day: 28 },
    )
    expect(dates.map((date) => `${date.year}-${date.month}-${date.day}`)).toEqual([
      '2026-11-28',
      '2026-11-29',
      '2026-12-12',
      '2026-12-13',
    ])
    expect(start.getUTCDay()).toBe(6)
  })

  it('skips months without the anchor date instead of sliding', () => {
    const dates = expandLocalDates({ frequency: 'monthly', interval: 1, count: 4 }, { year: 2026, month: 1, day: 31 })
    expect(dates.map((date) => `${date.month}-${date.day}`)).toEqual(['1-31', '3-31', '5-31', '7-31'])
  })

  it('stops at until (inclusive, local date)', () => {
    const dates = expandLocalDates(
      { frequency: 'daily', interval: 1, until: '2026-12-01' },
      { year: 2026, month: 11, day: 28 },
    )
    expect(dates).toHaveLength(4)
  })

  it('moves a spring-forward occurrence to the first valid instant', () => {
    const result = slots(
      { frequency: 'daily', interval: 1, count: 3 },
      'America/New_York',
      new Date('2026-03-07T07:30:00Z'), // 02:30 EST
    )
    expect(result.map((slot) => slot.startsAt.toISOString())).toEqual([
      '2026-03-07T07:30:00.000Z',
      '2026-03-08T07:30:00.000Z', // 03:30 EDT, shifted out of the gap
      '2026-03-09T06:30:00.000Z', // 02:30 EDT
    ])
  })

  it('never expands past the horizon or the 366-occurrence cap', () => {
    const daily = slots({ frequency: 'daily', interval: 1 })
    expect(daily.length).toBeLessThanOrEqual(MAX_OCCURRENCES_PER_SERIES)
    expect(daily.length).toBeGreaterThan(150)
    const capped = slots({ frequency: 'daily', interval: 1, count: 366 })
    expect(capped.length).toBeLessThanOrEqual(MAX_OCCURRENCES_PER_SERIES)
  })

  it('validates rule bounds', () => {
    expect(validateRule({ frequency: 'weekly', interval: 1, weekdays: [0, 1] }, '2026-11-28')).toBeNull()
    expect(validateRule({ frequency: 'weekly', interval: 1 }, '2026-11-28')).toBe('weekdays')
    expect(validateRule({ frequency: 'daily', interval: 0 }, '2026-11-28')).toBe('interval')
    expect(validateRule({ frequency: 'daily', interval: 1, count: 500 }, '2026-11-28')).toBe('count')
    expect(validateRule({ frequency: 'daily', interval: 1, until: '2026-11-27' }, '2026-11-28')).toBe('until')
  })
})
