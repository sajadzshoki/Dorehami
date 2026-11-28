/** GET /api/v1/admin/communities — review and suspension queue. */
import { database, handleApi, ok, readQueryValidated, requireAdmin } from '../../../../utils/http'
import { adminCommunityQuerySchema } from '../../../../services/admin/validation'
import { listAdminCommunities } from '../../../../services/admin/communities'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    await requireAdmin(event)
    const query = readQueryValidated(event, adminCommunityQuerySchema)
    return ok(await listAdminCommunities(database(), query))
  }),
)
