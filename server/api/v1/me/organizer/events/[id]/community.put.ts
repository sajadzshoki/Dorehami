/** PUT /api/v1/me/organizer/events/:id/community — organizer links their own event. */
import { getRouterParam } from 'h3'
import { database, handleApi, ok, readBodyValidated, requireAuth } from '../../../../../../utils/http'
import { apiError } from '../../../../../../utils/errors'
import { communityLinkSchema } from '../../../../../../services/communities/validation'
import { linkEventCommunity } from '../../../../../../services/communities/communities'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const auth = await requireAuth(event)
    const id = getRouterParam(event, 'id')
    if (!id) throw apiError(404, 'NOT_FOUND')
    const body = await readBodyValidated(event, communityLinkSchema)
    return ok(await linkEventCommunity(database(), auth.user.id, id, body.communityId))
  }),
)
