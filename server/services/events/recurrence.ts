/**
 * Recurrence expansion (ADR-0007).
 *
 * A series stores a small RFC-5545-inspired rule and expands it **in the event's
 * local wall clock**, never in server time. Occurrences are materialized rows
 * (up to six months ahead), so registration, capacity and cancellation are the
 * same code path for a single event and a recurring one.
 *
 * Two limits are deliberate: at most 366 occurrences per series (T-16) and a
 * rolling six-month horizon. Both are enforced here so a malicious or accidental
 * rule cannot generate an unbounded table.
 */
import type { RecurrenceRule } from '../../../db/schema'
import type { WallClock } from './time'
import { addDays, addMonths, instantFromWallClock, isoDate, parseIsoDate, wallClockOf, weekdayOf } from './time'

export const MAX_OCCURRENCES_PER_SERIES = 366
export const MATERIALIZATION_DAYS = 183

export interface OccurrenceSlot {
  startsAt: Date
  endsAt: Date
}

export interface SeriesDefinition {
  rule: RecurrenceRule
  /** First occurrence; also the anchor for the local time of every occurrence. */
  anchorAt: Date
  timezone: string
  durationMinutes: number
}

export function materializationHorizon(from: Date): Date {
  return new Date(from.getTime() + MATERIALIZATION_DAYS * 24 * 60 * 60 * 1000)
}

type DateOnly = { year: number; month: number; day: number }

/**
 * Local dates the rule selects, in ascending order. Separated from instant
 * conversion so the calendar logic can be unit-tested without DST subtleties.
 */
export function expandLocalDates(
  rule: RecurrenceRule,
  anchorDate: DateOnly,
  limit = MAX_OCCURRENCES_PER_SERIES,
): DateOnly[] {
  const interval = Math.max(1, rule.interval || 1)
  const until = rule.until ? parseIsoDate(rule.until) : null
  const max = Math.min(limit, rule.count ?? limit, MAX_OCCURRENCES_PER_SERIES)
  const dates: DateOnly[] = []

  const beyondUntil = (date: DateOnly) => (until ? isoDate(date) > isoDate(until) : false)

  if (rule.frequency === 'daily') {
    for (let index = 0; dates.length < max; index += 1) {
      const date = addDays(anchorDate, index * interval)
      if (beyondUntil(date)) break
      dates.push(date)
    }
    return dates
  }

  if (rule.frequency === 'weekly') {
    // Weeks are counted from the anchor's own weekday (not from Sunday): with
    // "every 2 weeks on Sat+Sun" anchored on a Saturday, the second session is
    // the very next day, which is what a user picking those two days expects.
    const weekdays = [...new Set(rule.weekdays ?? [weekdayOf(anchorDate)])].sort((a, b) => a - b)
    const anchorWeekday = weekdayOf(anchorDate)
    for (let week = 0; dates.length < max; week += interval) {
      const weekDates = weekdays
        .map((weekday) => addDays(anchorDate, week * 7 + ((weekday - anchorWeekday + 7) % 7)))
        .sort((left, right) => isoDate(left).localeCompare(isoDate(right)))
      for (const date of weekDates) {
        if (beyondUntil(date)) return dates
        dates.push(date)
        if (dates.length >= max) return dates
      }
    }
    return dates
  }

  // Monthly: same day-of-month; months that do not contain it are skipped.
  for (let index = 0; dates.length < max; index += 1) {
    const date = addMonths(anchorDate, index * interval)
    if (!date) continue
    if (beyondUntil(date)) break
    dates.push(date)
  }
  return dates
}

/** Expand a series into concrete UTC slots within the materialization horizon. */
export function expandSeries(
  definition: SeriesDefinition,
  horizonEnd: Date,
  limit = MAX_OCCURRENCES_PER_SERIES,
): OccurrenceSlot[] {
  const anchor: WallClock = wallClockOf(definition.anchorAt, definition.timezone)
  const anchorDate = { year: anchor.year, month: anchor.month, day: anchor.day }
  const wall = { hour: anchor.hour, minute: anchor.minute }

  const slots: OccurrenceSlot[] = []
  for (const date of expandLocalDates(definition.rule, anchorDate, limit)) {
    const startsAt = instantFromWallClock({ ...date, ...wall }, definition.timezone)
    // A weekly rule can include days earlier in the anchor's week; those are not
    // part of the series. A DST gap can also move a slot; `startsAt` is what we
    // compare, because that is the instant users will see.
    if (startsAt.getTime() < definition.anchorAt.getTime()) continue
    if (startsAt.getTime() > horizonEnd.getTime()) break
    slots.push({
      startsAt,
      endsAt: new Date(startsAt.getTime() + definition.durationMinutes * 60_000),
    })
    if (slots.length >= limit) break
  }
  return slots
}

/** Rule validation shared by the API schema and the service (defence in depth). */
export function validateRule(rule: RecurrenceRule, anchorLocalDate: string): string | null {
  if (!Number.isInteger(rule.interval) || rule.interval < 1 || rule.interval > 12) return 'interval'
  if (rule.frequency === 'weekly' && (!rule.weekdays || rule.weekdays.length === 0)) return 'weekdays'
  if (rule.weekdays) {
    if (rule.weekdays.length > 7) return 'weekdays'
    if (rule.weekdays.some((day) => !Number.isInteger(day) || day < 0 || day > 6)) return 'weekdays'
  }
  if (
    rule.count !== undefined &&
    (!Number.isInteger(rule.count) || rule.count < 1 || rule.count > MAX_OCCURRENCES_PER_SERIES)
  ) {
    return 'count'
  }
  if (rule.until !== undefined) {
    const parsed = parseIsoDate(rule.until)
    if (!parsed) return 'until'
    if (isoDate(parsed) < anchorLocalDate) return 'until'
  }
  if (rule.count !== undefined && rule.until !== undefined) return 'count_or_until'
  return null
}
