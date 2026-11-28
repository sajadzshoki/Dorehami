/** GET /api/v1/admin/users/:id — one user's administrative summary. */
import { getRouterParam } from 'h3'
import { database, handleApi, ok, requireAdmin } from '../../../../utils/http'
import { apiError } from '../../../../utils/errors'
import { getAdminUser } from '../../../../services/admin/users'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    await requireAdmin(event)
    const id = getRouterParam(event, 'id')
    if (!id) throw apiError(404, 'NOT_FOUND')
    return ok({ user: await getAdminUser(database(), id) })
  }),
)
