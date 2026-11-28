/** POST /api/v1/comments/:id/reactions — toggle a like (members only). */
import { getRouterParam } from 'h3'
import { database, handleApi, ok, requireAuth } from '../../../../utils/http'
import { apiError } from '../../../../utils/errors'
import { toggleReaction } from '../../../../services/communities/posts'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const auth = await requireAuth(event)
    const id = getRouterParam(event, 'id')
    if (!id) throw apiError(404, 'NOT_FOUND')
    return ok(await toggleReaction(database(), auth.user.id, { type: 'comment', id }))
  }),
)
