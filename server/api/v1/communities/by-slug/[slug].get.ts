/** GET /api/v1/communities/:slug — public detail for a published community. */
import { getRouterParam } from 'h3'
import { currentAuth, database, handleApi, ok } from '../../../../utils/http'
import { apiError } from '../../../../utils/errors'
import { findCommunityBySlugDetail } from '../../../../services/communities/communities'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const slug = getRouterParam(event, 'slug')
    if (!slug) throw apiError(404, 'NOT_FOUND')
    const auth = await currentAuth(event)
    const community = await findCommunityBySlugDetail(database(), slug, auth?.user.id)
    if (!community) throw apiError(404, 'NOT_FOUND')
    if (!auth) setResponseHeader(event, 'cache-control', 'public, max-age=60, stale-while-revalidate=300')
    return ok({ community })
  }),
)
