/** DELETE /api/v1/communities/:id — archive, never cascade into events. */
import { getRouterParam } from 'h3'
import { database, handleApi, ok, readBodyValidated, requireAuth } from '../../../utils/http'
import { apiError } from '../../../utils/errors'
import { archiveCommunity } from '../../../services/communities/communities'
import { archiveSchema } from '../../../services/communities/validation'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const auth = await requireAuth(event)
    const id = getRouterParam(event, 'id')
    if (!id) throw apiError(404, 'NOT_FOUND')
    const body = await readBodyValidated(event, archiveSchema).catch(() => ({ reason: undefined }))
    await archiveCommunity(database(), auth.user.id, id, body.reason?.slice(0, 500) ?? null)
    return ok({ archived: true })
  }),
)
