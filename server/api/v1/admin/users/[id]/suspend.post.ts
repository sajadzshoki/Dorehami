/** POST /api/v1/admin/users/:id/suspend — confirmed, audited suspension. */
import { getRouterParam } from 'h3'
import { database, handleApi, ok, readBodyValidated, requireAdmin } from '../../../../../utils/http'
import { apiError } from '../../../../../utils/errors'
import { suspendUserSchema } from '../../../../../services/admin/validation'
import { suspendUser } from '../../../../../services/admin/users'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const auth = await requireAdmin(event)
    const id = getRouterParam(event, 'id')
    if (!id) throw apiError(404, 'NOT_FOUND')
    const body = await readBodyValidated(event, suspendUserSchema)
    return ok(await suspendUser(database(), auth.user.id, id, body.reason))
  }),
)
