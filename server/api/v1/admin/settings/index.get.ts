/** GET /api/v1/admin/settings — the fixed, non-secret settings registry. */
import { database, handleApi, ok, requireAdmin } from '../../../../utils/http'
import { listSettings } from '../../../../services/admin/settings'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    await requireAdmin(event)
    return ok({ settings: await listSettings(database()) })
  }),
)
