/** PATCH /api/v1/communities/:id — manager-only edits. */
import { getRouterParam } from 'h3'
import { database, handleApi, ok, readBodyValidated, requireAuth } from '../../../utils/http'
import { apiError } from '../../../utils/errors'
import { communityUpdateSchema } from '../../../services/communities/validation'
import { updateCommunity } from '../../../services/communities/communities'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const auth = await requireAuth(event)
    const id = getRouterParam(event, 'id')
    if (!id) throw apiError(404, 'NOT_FOUND')
    const body = (await readBodyValidated(event, communityUpdateSchema)) as Record<string, never>
    return ok({ community: await updateCommunity(database(), auth.user.id, id, body) })
  }),
)
