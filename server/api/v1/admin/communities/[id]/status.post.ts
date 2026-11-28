/** POST /api/v1/admin/communities/:id/status — suspend or restore, audited. */
import { getRouterParam } from 'h3'
import { database, handleApi, ok, readBodyValidated, requireAdmin } from '../../../../../utils/http'
import { apiError } from '../../../../../utils/errors'
import { adminCommunityStatusSchema } from '../../../../../services/admin/validation'
import { setCommunityModerationState } from '../../../../../services/admin/communities'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const auth = await requireAdmin(event)
    const id = getRouterParam(event, 'id')
    if (!id) throw apiError(404, 'NOT_FOUND')
    const body = await readBodyValidated(event, adminCommunityStatusSchema)
    return ok({
      community: await setCommunityModerationState(database(), auth.user.id, id, body.action, body.reason ?? null),
    })
  }),
)
