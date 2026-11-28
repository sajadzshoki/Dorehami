/** Shapes crossing the event service boundary (API-CONTRACTS §8/§9). */
import type { RecurrenceRule } from '../../../db/schema'

export type EventFormatView = 'in_person' | 'online' | 'hybrid'
export type EventStatusView = 'draft' | 'pending_review' | 'published' | 'rejected' | 'unpublished' | 'cancelled'

export interface CityView {
  slug: string
  nameFa: string
  nameEn: string
}

export interface OrganizerSummary {
  slug: string
  displayName: string
}

export interface OccurrenceView {
  id: string
  startsAt: string
  endsAt: string
  capacity: number
  registeredCount: number
  spotsLeft: number
  status: 'scheduled' | 'cancelled'
  revision: number
  individuallyEdited: boolean
  cancelledAt: string | null
  cancellationReason: string | null
  /** Only for the organizer or a confirmed registrant; null otherwise. */
  joinUrl: string | null
  /** The acting viewer's own state for this occurrence. */
  registeredByViewer: boolean
  registrationId: string | null
}

export interface EventSummary {
  id: string
  slug: string
  title: string
  summary: string
  format: EventFormatView
  city: CityView | null
  categories: string[]
  organizer: OrganizerSummary
  community: { id: string; slug: string; name: string } | null
  timezone: string
  contentLocale: 'fa' | 'en'
  nextOccurrence: OccurrenceView | null
  upcomingOccurrences: number
  publishedAt: string | null
}

export interface EventDetail extends EventSummary {
  description: string
  venueText: string | null
  occurrences: OccurrenceView[]
  status: EventStatusView
  viewer: {
    authenticated: boolean
    registered: boolean
    canRegister: boolean
    reason: string | null
  }
}

export interface OrganizerEvent extends EventDetail {
  capacityDefault: number
  series: {
    rule: RecurrenceRule
    anchorAt: string
    durationMinutes: number
    materializedUntil: string
  } | null
}

export interface EventInput {
  title: string
  description: string
  format: EventFormatView
  city?: string | null | undefined
  venueText?: string | null | undefined
  onlineUrl?: string | null | undefined
  capacity: number
  contentLocale: 'fa' | 'en'
  timezone: string
  categories: string[]
  startAt: string
  durationMinutes: number
  recurrence?: RecurrenceRule | null | undefined
  slug?: string | undefined
}
