/** DELETE /api/v1/blocks/:userId — unblock. */
import { getRouterParam } from 'h3'
import { database, handleApi, ok, requireAuth } from '../../../utils/http'
import { apiError } from '../../../utils/errors'
import { unblockUser } from '../../../services/social/blocks'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const auth = await requireAuth(event)
    const userId = getRouterParam(event, 'userId')
    if (!userId) throw apiError(404, 'NOT_FOUND')
    await unblockUser(database(), auth.user.id, userId)
    return ok({ unblocked: true })
  }),
)
