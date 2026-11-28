/**
 * API event → the presentation shape the existing cards and rails render.
 *
 * The Phase 2 components were designed against a richer demo shape (two authored
 * languages, price, community). The real API stores one authored description and
 * no pricing; this adapter maps what exists and uses honest defaults for what
 * does not (free, no community link). It is the only place that translation
 * happens, so a card can never invent a field the API does not return.
 */
import type { DemoEvent } from '~/data/events'
import type { EventFormat, EventSummary, OccurrenceView } from '~/types/events'
import type { MediaCrop, MediaName } from '~/data/media.generated'

const CATEGORY_IMAGE: Record<string, MediaName> = {
  music: 'music',
  outdoors: 'hiking',
  learning: 'bookclub',
  food: 'streetfood',
  tech: 'boardgames',
  culture: 'photowalk',
  sport: 'cycling',
  craft: 'pottery',
}

const IMAGE_POSITION: Record<string, string> = {
  music: 'center 40%',
  outdoors: 'center 55%',
  learning: 'center 45%',
  food: 'center 60%',
  tech: 'center 50%',
  culture: 'center 45%',
  sport: 'center 55%',
  craft: 'center 50%',
}

export function mediaForCategory(slug: string | undefined): { name: MediaName; position: string } {
  const name = (slug && CATEGORY_IMAGE[slug]) || 'rooftop'
  return { name, position: (slug && IMAGE_POSITION[slug]) || 'center 50%' }
}

export function ogImageForCategory(slug: string | undefined): string {
  const { name } = mediaForCategory(slug)
  return `/media/${name}/${name}-wide-1024.webp`
}

export function eventFormatLabel(format: EventFormat, fa: boolean): string {
  if (format === 'online') return fa ? 'آنلاین' : 'Online'
  if (format === 'hybrid') return fa ? 'ترکیبی' : 'Hybrid'
  return fa ? 'حضوری' : 'In person'
}

/** `undefined` for an event with no upcoming occurrence: nothing to show yet. */
export function toEventCard(event: EventSummary, override?: OccurrenceView): DemoEvent | undefined {
  const occurrence = override ?? event.nextOccurrence
  if (!occurrence) return undefined
  const startsAt = occurrence.startsAt
  const durationMinutes = Math.max(
    15,
    Math.round((new Date(occurrence.endsAt).getTime() - new Date(startsAt).getTime()) / 60_000),
  )
  const category = (event.categories[0] ?? 'culture') as DemoEvent['category']
  const { name, position } = mediaForCategory(event.categories[0])
  const city = event.city
  const online = event.format === 'online'
  const venue = online ? { fa: 'آنلاین', en: 'Online' } : { fa: city?.nameFa ?? '', en: city?.nameEn ?? '' }
  const host = event.organizer.displayName

  return {
    id: event.slug,
    title: { fa: event.title, en: event.title },
    summary: { fa: event.summary, en: event.summary },
    category,
    startsAt,
    timeZone: event.timezone,
    durationMinutes,
    city: city ? { fa: city.nameFa, en: city.nameEn } : { fa: 'آنلاین', en: 'Online' },
    cityId: (city?.slug ?? 'tehran') as DemoEvent['cityId'],
    venue,
    format: online ? 'online' : 'in-person',
    price: 'free',
    priceLabel: { fa: 'رایگان', en: 'Free' },
    capacity: occurrence.capacity,
    registered: occurrence.registeredCount,
    hostName: { fa: host, en: host },
    hostInitials: host.slice(0, 2),
    image: {
      name,
      crop: 'card' as MediaCrop,
      position,
      alt: { fa: event.title, en: event.title },
    },
  }
}

export function occurrenceDurationMinutes(occurrence: OccurrenceView): number {
  return Math.max(
    15,
    Math.round((new Date(occurrence.endsAt).getTime() - new Date(occurrence.startsAt).getTime()) / 60_000),
  )
}
