/** POST /api/v1/communities/:id/members/decide — approve/reject a pending request. */
import { getRouterParam } from 'h3'
import { database, handleApi, ok, readBodyValidated, requireAuth } from '../../../../../utils/http'
import { apiError } from '../../../../../utils/errors'
import { membershipDecisionSchema } from '../../../../../services/communities/validation'
import { decideMembership } from '../../../../../services/communities/communities'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const auth = await requireAuth(event)
    const id = getRouterParam(event, 'id')
    if (!id) throw apiError(404, 'NOT_FOUND')
    const body = await readBodyValidated(event, membershipDecisionSchema)
    return ok(await decideMembership(database(), auth.user.id, id, body.userId, body.decision))
  }),
)
