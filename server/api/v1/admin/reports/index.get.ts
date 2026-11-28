/** GET /api/v1/admin/reports — open report queue (admin only). */
import { database, handleApi, ok, readQueryValidated, requireAdmin } from '../../../../utils/http'
import { z } from 'zod'
import { listReports } from '../../../../services/social/reports'

const querySchema = z
  .object({
    status: z.enum(['open', 'under_review', 'resolved_action_taken', 'resolved_no_action']).optional(),
    page: z.coerce.number().int().min(1).default(1),
  })
  .strict()

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    await requireAdmin(event)
    const query = readQueryValidated(event, querySchema)
    return ok(await listReports(database(), query.status, query.page))
  }),
)
