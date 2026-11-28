/** GET /api/v1/admin/organizers — verification and capability queue. */
import { database, handleApi, ok, readQueryValidated, requireAdmin } from '../../../../utils/http'
import { adminOrganizerQuerySchema } from '../../../../services/admin/validation'
import { listAdminOrganizers } from '../../../../services/admin/organizers'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    await requireAdmin(event)
    const query = readQueryValidated(event, adminOrganizerQuerySchema)
    return ok(await listAdminOrganizers(database(), query))
  }),
)
