/**
 * Request schemas for the events module.
 *
 * Strict objects everywhere: an unknown key is a 400, never a silent no-op, and
 * no schema accepts a user id, a role, an organizer id or a publication status
 * from the client. `startAt` must carry an explicit offset (`Z` or `±HH:MM`) so
 * a client cannot rely on the server's locale to interpret a naive timestamp.
 */
import { z } from 'zod'
import { EVENT_FORMATS } from '../../../db/schema'

const ISO_INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/
const SLUG = /^[a-z0-9](?:[a-z0-9-]{1,78}[a-z0-9])$/
const LOCAL_DATE = /^\d{4}-\d{2}-\d{2}$/

export const instantSchema = z.string().trim().regex(ISO_INSTANT, 'invalid_datetime').max(40)

export const recurrenceSchema = z
  .object({
    frequency: z.enum(['daily', 'weekly', 'monthly']),
    interval: z.number().int().min(1).max(12).default(1),
    weekdays: z.array(z.number().int().min(0).max(6)).max(7).optional(),
    count: z.number().int().min(1).max(366).optional(),
    until: z.string().regex(LOCAL_DATE, 'invalid_date').optional(),
  })
  .strict()

export const eventCreateSchema = z
  .object({
    title: z.string().trim().min(3).max(140),
    description: z.string().trim().min(10).max(5000),
    format: z.enum(EVENT_FORMATS),
    city: z.string().trim().max(60).nullable().optional(),
    venueText: z.string().trim().max(300).nullable().optional(),
    onlineUrl: z.string().trim().max(500).nullable().optional(),
    capacity: z.number().int().min(1).max(10_000),
    contentLocale: z.enum(['fa', 'en']).default('fa'),
    timezone: z.string().trim().min(1).max(64).default('Asia/Tehran'),
    categories: z.array(z.string().trim().min(1).max(40)).min(1).max(3),
    startAt: instantSchema,
    durationMinutes: z.number().int().min(15).max(10_080),
    recurrence: recurrenceSchema.nullable().optional(),
    slug: z.string().regex(SLUG, 'invalid_slug').optional(),
  })
  .strict()

export const eventUpdateSchema = z
  .object({
    title: z.string().trim().min(3).max(140).optional(),
    description: z.string().trim().min(10).max(5000).optional(),
    format: z.enum(EVENT_FORMATS).optional(),
    city: z.string().trim().max(60).nullable().optional(),
    venueText: z.string().trim().max(300).nullable().optional(),
    onlineUrl: z.string().trim().max(500).nullable().optional(),
    capacityDefault: z.number().int().min(1).max(10_000).optional(),
    categories: z.array(z.string().trim().min(1).max(40)).min(1).max(3).optional(),
  })
  .strict()

export const occurrenceCreateSchema = z
  .object({
    startsAt: instantSchema,
    endsAt: instantSchema,
    capacity: z.number().int().min(1).max(10_000).optional(),
  })
  .strict()

export const occurrenceUpdateSchema = z
  .object({
    startsAt: instantSchema.optional(),
    endsAt: instantSchema.optional(),
    capacity: z.number().int().min(1).max(10_000).optional(),
    revision: z.number().int().min(1),
  })
  .strict()

export const seriesUpdateSchema = z
  .object({
    rule: recurrenceSchema,
    durationMinutes: z.number().int().min(15).max(10_080).optional(),
  })
  .strict()

export const cancelSchema = z.object({ reason: z.string().trim().max(500).nullable().optional() }).strict()

export const organizerActivationSchema = z
  .object({
    displayName: z.string().trim().min(2).max(80).optional(),
    bio: z.string().trim().max(600).nullable().optional(),
    slug: z.string().regex(SLUG, 'invalid_slug').optional(),
  })
  .strict()

export const reviewSchema = z
  .object({
    decision: z.enum(['approve', 'reject']),
    reason: z.string().trim().max(500).optional(),
  })
  .strict()

export const discoveryQuerySchema = z
  .object({
    q: z.string().trim().max(120).optional(),
    category: z
      .union([z.string().trim().max(40), z.array(z.string().trim().max(40))])
      .optional()
      .transform((value) => (value === undefined ? undefined : Array.isArray(value) ? value : [value])),
    city: z
      .union([z.string().trim().max(60), z.array(z.string().trim().max(60))])
      .optional()
      .transform((value) => (value === undefined ? undefined : Array.isArray(value) ? value : [value])),
    format: z
      .union([z.enum(EVENT_FORMATS), z.array(z.enum(EVENT_FORMATS))])
      .optional()
      .transform((value) => (value === undefined ? undefined : Array.isArray(value) ? value : [value])),
    from: z.string().regex(LOCAL_DATE).optional(),
    to: z.string().regex(LOCAL_DATE).optional(),
    timezone: z.string().trim().max(64).optional(),
    sort: z.enum(['soonest', 'popular', 'newest']).optional(),
    page: z.coerce.number().int().min(1).max(500).optional(),
    pageSize: z.coerce.number().int().min(1).max(48).optional(),
  })
  .strict()

export const calendarQuerySchema = z
  .object({
    from: z.string().regex(LOCAL_DATE).optional(),
    to: z.string().regex(LOCAL_DATE).optional(),
    timezone: z.string().trim().max(64).optional(),
    category: z
      .union([z.string().trim().max(40), z.array(z.string().trim().max(40))])
      .optional()
      .transform((value) => (value === undefined ? undefined : Array.isArray(value) ? value : [value])),
    city: z
      .union([z.string().trim().max(60), z.array(z.string().trim().max(60))])
      .optional()
      .transform((value) => (value === undefined ? undefined : Array.isArray(value) ? value : [value])),
  })
  .strict()

export const notificationReadSchema = z.object({ ids: z.array(z.string().uuid()).max(100).optional() }).strict()

export type EventCreateInput = z.infer<typeof eventCreateSchema>
export type EventUpdateInput = z.infer<typeof eventUpdateSchema>
export type OccurrenceUpdateInput = z.infer<typeof occurrenceUpdateSchema>
export type SeriesUpdateInput = z.infer<typeof seriesUpdateSchema>
export type DiscoveryQuery = z.infer<typeof discoveryQuerySchema>
