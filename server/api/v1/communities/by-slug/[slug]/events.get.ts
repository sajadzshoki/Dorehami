/** GET /api/v1/communities/:slug/events — upcoming events linked to a community. */
import { getRouterParam } from 'h3'
import { currentAuth, database, handleApi, ok } from '../../../../../utils/http'
import { apiError } from '../../../../../utils/errors'
import { findCommunityBySlug } from '../../../../../services/communities/communities'
import { discoverEvents } from '../../../../../services/events/discovery'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const slug = getRouterParam(event, 'slug')
    if (!slug) throw apiError(404, 'NOT_FOUND')
    const community = await findCommunityBySlug(database(), slug)
    if (!community) throw apiError(404, 'NOT_FOUND')
    const auth = await currentAuth(event)
    const result = await discoverEvents(database(), { community: slug, pageSize: 12 }, new Date(), auth?.user.id)
    return ok({ ...result, community: { id: community.id, slug: community.slug, name: community.name } })
  }),
)
