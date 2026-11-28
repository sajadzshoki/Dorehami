/** GET /api/v1/organizers/:slug — public organizer page (published upcoming events). */
import { getRouterParam } from 'h3'
import { database, handleApi, ok } from '../../../utils/http'
import { apiError } from '../../../utils/errors'
import { getOrganizerPage } from '../../../services/events/discovery'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const slug = getRouterParam(event, 'slug')
    if (!slug) throw apiError(404, 'NOT_FOUND')
    const page = await getOrganizerPage(database(), slug)
    if (!page) throw apiError(404, 'NOT_FOUND')
    setResponseHeader(event, 'cache-control', 'public, max-age=120')
    return ok(page)
  }),
)
