/** DELETE /api/v1/communities/:id/members/:userId/manager — demote a manager. */
import { getRouterParam } from 'h3'
import { database, handleApi, ok, requireAuth } from '../../../../../../utils/http'
import { apiError } from '../../../../../../utils/errors'
import { setManager } from '../../../../../../services/communities/communities'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const auth = await requireAuth(event)
    const id = getRouterParam(event, 'id')
    const userId = getRouterParam(event, 'userId')
    if (!id || !userId) throw apiError(404, 'NOT_FOUND')
    await setManager(database(), auth.user.id, id, userId, false)
    return ok({ updated: true })
  }),
)
