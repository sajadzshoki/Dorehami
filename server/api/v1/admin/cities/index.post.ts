/** POST /api/v1/admin/cities — create a taxonomy city. */
import { setResponseStatus } from 'h3'
import { database, handleApi, ok, readBodyValidated, requireAdmin } from '../../../../utils/http'
import { cityCreateSchema } from '../../../../services/admin/validation'
import { createCity } from '../../../../services/admin/taxonomy'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const auth = await requireAdmin(event)
    const body = await readBodyValidated(event, cityCreateSchema)
    setResponseStatus(event, 201)
    return ok({ city: await createCity(database(), auth.user.id, body) })
  }),
)
