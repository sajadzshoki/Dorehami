/** DELETE /api/v1/comments/:id — author or manager soft-removes a comment. */
import { getRouterParam } from 'h3'
import { database, handleApi, ok, requireAuth } from '../../../utils/http'
import { apiError } from '../../../utils/errors'
import { removeComment } from '../../../services/communities/posts'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const auth = await requireAuth(event)
    const id = getRouterParam(event, 'id')
    if (!id) throw apiError(404, 'NOT_FOUND')
    await removeComment(database(), auth.user.id, id)
    return ok({ removed: true })
  }),
)
