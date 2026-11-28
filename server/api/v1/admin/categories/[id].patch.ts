/** PATCH /api/v1/admin/categories/:id — rename or deactivate a category. */
import { getRouterParam } from 'h3'
import { database, handleApi, ok, readBodyValidated, requireAdmin } from '../../../../utils/http'
import { apiError } from '../../../../utils/errors'
import { taxonomyUpdateSchema } from '../../../../services/admin/validation'
import { updateCategory } from '../../../../services/admin/taxonomy'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const auth = await requireAdmin(event)
    const id = getRouterParam(event, 'id')
    if (!id) throw apiError(404, 'NOT_FOUND')
    const body = await readBodyValidated(event, taxonomyUpdateSchema)
    return ok({ category: await updateCategory(database(), auth.user.id, id, body) })
  }),
)
