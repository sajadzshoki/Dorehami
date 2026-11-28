/**
 * GET /api/v1/events/:slug/calendar.ics — the event as an iCalendar feed.
 *
 * Public data only (ADR-0012/D-14 note): no attendee information and no join
 * URL. A confirmed registrant already has the join link on the page; putting it
 * in a cacheable, unauthenticated feed would leak it.
 */
import { getRouterParam } from 'h3'
import { config, database, handleApi } from '../../../../utils/http'
import { apiError } from '../../../../utils/errors'
import { getPublicEventBySlug } from '../../../../services/events/discovery'
import { buildEventIcs, icsFilename } from '../../../../services/events/ics'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const slug = getRouterParam(event, 'slug')
    if (!slug) throw apiError(404, 'NOT_FOUND')
    const detail = await getPublicEventBySlug(database(), slug, { userId: null })
    if (!detail || detail.status !== 'published') throw apiError(404, 'NOT_FOUND')

    const current = config()
    const baseUrl = current.appBaseUrl ?? 'http://localhost:3000'
    setResponseHeader(event, 'content-type', 'text/calendar; charset=utf-8')
    setResponseHeader(event, 'content-disposition', `attachment; filename="${icsFilename(detail.slug)}"`)
    setResponseHeader(event, 'cache-control', 'public, max-age=300')
    return buildEventIcs(detail, baseUrl)
  }),
)
