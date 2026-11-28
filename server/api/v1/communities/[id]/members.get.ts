/** GET /api/v1/communities/:id/members — managers only; identities are not public. */
import { getRouterParam } from 'h3'
import { database, handleApi, ok, readQueryValidated, requireAuth } from '../../../../utils/http'
import { apiError } from '../../../../utils/errors'
import { membersQuerySchema } from '../../../../services/communities/validation'
import { listMembers } from '../../../../services/communities/communities'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const auth = await requireAuth(event)
    const id = getRouterParam(event, 'id')
    if (!id) throw apiError(404, 'NOT_FOUND')
    const query = readQueryValidated(event, membersQuerySchema)
    return ok({ members: await listMembers(database(), auth.user.id, id, query.status) })
  }),
)
