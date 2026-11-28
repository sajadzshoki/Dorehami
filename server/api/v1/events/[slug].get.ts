/**
 * GET /api/v1/events/:slug — one public event, including its occurrences and
 * the caller's own registration state. Drafts are a 404 for everyone but their
 * organizer and platform admins; they are never a 403 (that would confirm the
 * existence of an unpublished event to a stranger).
 */
import { getRouterParam } from 'h3'
import { currentAuth, database, handleApi, ok } from '../../../utils/http'
import { getPublicEventBySlug } from '../../../services/events/discovery'
import { apiError } from '../../../utils/errors'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const slug = getRouterParam(event, 'slug')
    if (!slug) throw apiError(404, 'NOT_FOUND')
    const auth = await currentAuth(event)
    const detail = await getPublicEventBySlug(database(), slug, {
      userId: auth?.user.id ?? null,
      isAdmin: auth?.user.isPlatformAdmin,
    })
    if (!detail) throw apiError(404, 'NOT_FOUND')
    if (!auth) setResponseHeader(event, 'cache-control', 'public, max-age=60, stale-while-revalidate=300')
    return ok(detail)
  }),
)
