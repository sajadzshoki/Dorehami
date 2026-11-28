/** GET /api/v1/admin/audit-logs — authorized, read-only audit access. */
import { database, handleApi, ok, readQueryValidated, requireAdmin } from '../../../utils/http'
import { adminAuditQuerySchema } from '../../../services/admin/validation'
import { listAdminAudit } from '../../../services/admin/audit'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    await requireAdmin(event)
    const query = readQueryValidated(event, adminAuditQuerySchema)
    setResponseHeader(event, 'cache-control', 'private, no-store')
    return ok(await listAdminAudit(database(), query))
  }),
)
