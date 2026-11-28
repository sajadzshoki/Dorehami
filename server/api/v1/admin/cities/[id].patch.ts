/** PATCH /api/v1/admin/cities/:id — rename or deactivate a city. */
import { getRouterParam } from 'h3'
import { database, handleApi, ok, readBodyValidated, requireAdmin } from '../../../../utils/http'
import { apiError } from '../../../../utils/errors'
import { taxonomyUpdateSchema } from '../../../../services/admin/validation'
import { updateCity } from '../../../../services/admin/taxonomy'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const auth = await requireAdmin(event)
    const id = getRouterParam(event, 'id')
    if (!id) throw apiError(404, 'NOT_FOUND')
    const body = await readBodyValidated(event, taxonomyUpdateSchema)
    return ok({ city: await updateCity(database(), auth.user.id, id, body) })
  }),
)
