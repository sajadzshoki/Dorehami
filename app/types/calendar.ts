/** Shape of `GET /api/v1/calendar` for the month view. */
import type { EventSummary, OccurrenceView } from './events'

export interface ApiCalendar {
  data: {
    days: { date: string; items: { event: EventSummary; occurrence: OccurrenceView }[] }[]
    from: string
    to: string
    timezone: string
  }
}
