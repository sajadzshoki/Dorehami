/** POST /api/v1/admin/categories — create a taxonomy category. */
import { setResponseStatus } from 'h3'
import { database, handleApi, ok, readBodyValidated, requireAdmin } from '../../../../utils/http'
import { categoryCreateSchema } from '../../../../services/admin/validation'
import { createCategory } from '../../../../services/admin/taxonomy'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const auth = await requireAdmin(event)
    const body = await readBodyValidated(event, categoryCreateSchema)
    setResponseStatus(event, 201)
    return ok({ category: await createCategory(database(), auth.user.id, body) })
  }),
)
