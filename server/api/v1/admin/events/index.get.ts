/** GET /api/v1/admin/events — all events including review and moderation states. */
import { database, handleApi, ok, readQueryValidated, requireAdmin } from '../../../../utils/http'
import { adminEventQuerySchema } from '../../../../services/admin/validation'
import { listAdminEvents } from '../../../../services/admin/events'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    await requireAdmin(event)
    const query = readQueryValidated(event, adminEventQuerySchema)
    return ok(await listAdminEvents(database(), query))
  }),
)
