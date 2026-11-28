/**
 * Client-side shapes of the events API (API-CONTRACTS §8/§9).
 *
 * Kept separate from the server service types on purpose: the browser bundle
 * must not import server modules, and these interfaces document exactly what the
 * public JSON contains. Anything absent here (phone numbers, other attendees'
 * identities, the join URL for non-participants) is absent from the API too.
 */
export type EventFormat = 'in_person' | 'online' | 'hybrid'
export type EventStatus = 'draft' | 'pending_review' | 'published' | 'rejected' | 'unpublished' | 'cancelled'
export type OccurrenceStatus = 'scheduled' | 'cancelled'
export type RegistrationStatus = 'confirmed' | 'cancelled_by_user' | 'cancelled_by_event'

export interface CityView {
  slug: string
  nameFa: string
  nameEn: string
}

export interface OccurrenceView {
  id: string
  startsAt: string
  endsAt: string
  capacity: number
  registeredCount: number
  spotsLeft: number
  status: OccurrenceStatus
  revision: number
  individuallyEdited: boolean
  cancelledAt: string | null
  cancellationReason: string | null
  joinUrl: string | null
  registeredByViewer: boolean
  registrationId: string | null
}

export interface EventSummary {
  id: string
  slug: string
  title: string
  summary: string
  format: EventFormat
  city: CityView | null
  categories: string[]
  organizer: { slug: string; displayName: string }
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
  status: EventStatus
  viewer: {
    authenticated: boolean
    registered: boolean
    canRegister: boolean
    reason: string | null
  }
}

export interface RecurrenceRule {
  frequency: 'daily' | 'weekly' | 'monthly'
  interval: number
  weekdays?: number[]
  count?: number
  until?: string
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

export interface EventListResponse {
  data: { items: EventSummary[]; total: number; page: number; pageSize: number; hasMore: boolean }
}

export interface CalendarResponse {
  data: {
    days: { date: string; items: { event: EventSummary; occurrence: OccurrenceView }[] }[]
    from: string
    to: string
    timezone: string
  }
}

export interface RegistrationView {
  id: string
  status: RegistrationStatus
  registeredAt: string
  cancelledAt: string | null
  canCancel: boolean
  occurrence: OccurrenceView
  event: EventSummary
}

export interface SelfUser {
  id: string
  phone: string | null
  displayName: string
  bio: string | null
  city: CityView | null
  locale: 'fa' | 'en'
  interests: string[]
  profileVisibility: 'public' | 'participants-only' | 'hidden'
  attendeeListVisibility: 'public' | 'participants-only' | 'hidden'
  onboarded: boolean
  hasPassword: boolean
  isPlatformAdmin: boolean
  createdAt: string
}

export interface SessionResponse {
  data: { authenticated: false } | { authenticated: true; user: SelfUser }
}

export interface OrganizerProfile {
  userId: string
  slug: string
  displayName: string
  bio: string | null
  trustLevel: 'new' | 'established'
  verificationStatus: 'unverified' | 'pending' | 'verified' | 'rejected'
  verificationRequestedAt: string | null
  suspended: boolean
  createdAt: string
}
