/** POST /api/v1/admin/communities/:id/review — admin approves or rejects. */
import { getRouterParam } from 'h3'
import { database, handleApi, ok, readBodyValidated, requireAdmin } from '../../../../../utils/http'
import { apiError } from '../../../../../utils/errors'
import { reviewSchema } from '../../../../../services/events/validation'
import { reviewCommunity } from '../../../../../services/communities/communities'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const auth = await requireAdmin(event)
    const id = getRouterParam(event, 'id')
    if (!id) throw apiError(404, 'NOT_FOUND')
    const body = await readBodyValidated(event, reviewSchema)
    return ok({ community: await reviewCommunity(database(), auth.user.id, id, body.decision) })
  }),
)
