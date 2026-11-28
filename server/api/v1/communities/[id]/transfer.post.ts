/** POST /api/v1/communities/:id/transfer — founder transfers management. */
import { getRouterParam } from 'h3'
import { database, handleApi, ok, readBodyValidated, requireAuth } from '../../../../utils/http'
import { apiError } from '../../../../utils/errors'
import { managerSchema } from '../../../../services/communities/validation'
import { transferCommunity } from '../../../../services/communities/communities'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const auth = await requireAuth(event)
    const id = getRouterParam(event, 'id')
    if (!id) throw apiError(404, 'NOT_FOUND')
    const body = await readBodyValidated(event, managerSchema)
    await transferCommunity(database(), auth.user.id, id, body.userId)
    return ok({ transferred: true })
  }),
)
