/** GET /api/v1/admin/dashboard — real counts for the admin home. */
import { database, handleApi, ok, requireAdmin } from '../../../utils/http'
import { getAdminDashboard } from '../../../services/admin/dashboard'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    await requireAdmin(event)
    setResponseHeader(event, 'cache-control', 'private, no-store')
    return ok(await getAdminDashboard(database()))
  }),
)
