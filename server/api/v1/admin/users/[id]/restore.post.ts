/** POST /api/v1/admin/users/:id/restore — confirmed, audited restoration. */
import { getRouterParam } from 'h3'
import { database, handleApi, ok, readBodyValidated, requireAdmin } from '../../../../../utils/http'
import { apiError } from '../../../../../utils/errors'
import { restoreUserSchema } from '../../../../../services/admin/validation'
import { restoreUser } from '../../../../../services/admin/users'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const auth = await requireAdmin(event)
    const id = getRouterParam(event, 'id')
    if (!id) throw apiError(404, 'NOT_FOUND')
    await readBodyValidated(event, restoreUserSchema)
    await restoreUser(database(), auth.user.id, id)
    return ok({ restored: true })
  }),
)
