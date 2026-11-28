/**
 * AC-P4 timezone tests: wall clock ↔ instant, DST gap and fold.
 *
 * Tehran has had no DST since 2022, so the DST cases use America/New_York, where
 * the rules are stable and the gap/fold instants are known. The assertions are
 * on *instants* (Z), never on formatted strings produced with the host locale.
 */
import { describe, expect, it } from 'vitest'
import {
  dateInZone,
  instantFromWallClock,
  isValidTimeZone,
  parseIsoDate,
  startOfLocalDate,
  wallClockOf,
} from '../../server/services/events/time'

describe('timezone conversion', () => {
  it('converts a Tehran wall clock to UTC (+03:30)', () => {
    expect(
      instantFromWallClock({ year: 2026, month: 1, day: 15, hour: 9, minute: 0 }, 'Asia/Tehran').toISOString(),
    ).toBe('2026-01-15T05:30:00.000Z')
  })

  it('reads the local date from an instant, not the server date', () => {
    // 20:45Z is already the next day in Tehran.
    expect(dateInZone(new Date('2026-11-28T20:45:00Z'), 'Asia/Tehran')).toBe('2026-11-29')
    expect(dateInZone(new Date('2026-11-28T20:00:00Z'), 'Asia/Tehran')).toBe('2026-11-28')
  })

  it('shifts a spring-forward gap to the first valid instant', () => {
    // 02:30 on 2026-03-08 does not exist in New York; 03:30 EDT is 07:30 UTC.
    expect(
      instantFromWallClock({ year: 2026, month: 3, day: 8, hour: 2, minute: 30 }, 'America/New_York').toISOString(),
    ).toBe('2026-03-08T07:30:00.000Z')
  })

  it('resolves a fall-back fold to the earlier instant', () => {
    // 01:30 happens twice on 2026-11-01; the earlier one is EDT (05:30Z).
    expect(
      instantFromWallClock({ year: 2026, month: 11, day: 1, hour: 1, minute: 30 }, 'America/New_York').toISOString(),
    ).toBe('2026-11-01T05:30:00.000Z')
  })

  it('round-trips every hour across both transitions', () => {
    for (const [date, hours] of [
      ['2026-03-08', [0, 1, 3, 4, 12, 23]],
      ['2026-11-01', [0, 1, 2, 3, 12, 23]],
    ] as const) {
      const [year, month, day] = date.split('-').map(Number)
      for (const hour of hours) {
        const instant = instantFromWallClock(
          { year: year!, month: month!, day: day!, hour, minute: 0 },
          'America/New_York',
        )
        const wall = wallClockOf(instant, 'America/New_York')
        expect([wall.hour, wall.minute]).toEqual([hour, 0])
      }
    }
  })

  it('starts a local day at local midnight', () => {
    const start = startOfLocalDate({ year: 2026, month: 6, day: 1 }, 'Asia/Tehran')
    expect(start.toISOString()).toBe('2026-05-31T20:30:00.000Z')
  })

  it('rejects invalid zones and impossible dates', () => {
    expect(isValidTimeZone('Asia/Tehran')).toBe(true)
    expect(isValidTimeZone('Not/AZone')).toBe(false)
    expect(parseIsoDate('2026-02-30')).toBeNull()
    expect(parseIsoDate('2026-13-01')).toBeNull()
    expect(parseIsoDate('2026-02-28')).toEqual({ year: 2026, month: 2, day: 28 })
  })
})
