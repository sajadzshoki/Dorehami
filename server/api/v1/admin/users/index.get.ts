/** GET /api/v1/admin/users — paginated user management list. */
import { database, handleApi, ok, readQueryValidated, requireAdmin } from '../../../../utils/http'
import { adminUserQuerySchema } from '../../../../services/admin/validation'
import { listAdminUsers } from '../../../../services/admin/users'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    await requireAdmin(event)
    const query = readQueryValidated(event, adminUserQuerySchema)
    return ok(await listAdminUsers(database(), query))
  }),
)
