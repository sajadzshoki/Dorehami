/** POST /api/v1/communities/:id/publish — submit or publish per organizer trust. */
import { getRouterParam } from 'h3'
import { database, handleApi, ok, requireAuth } from '../../../../utils/http'
import { apiError } from '../../../../utils/errors'
import { publishCommunity } from '../../../../services/communities/communities'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const auth = await requireAuth(event)
    const id = getRouterParam(event, 'id')
    if (!id) throw apiError(404, 'NOT_FOUND')
    return ok({ community: await publishCommunity(database(), auth.user.id, id) })
  }),
)
