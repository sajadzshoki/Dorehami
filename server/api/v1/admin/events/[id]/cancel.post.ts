/** POST /api/v1/admin/events/:id/cancel — audited cancellation, registrants notified. */
import { getRouterParam } from 'h3'
import { database, handleApi, ok, readBodyValidated, requireAdmin } from '../../../../../utils/http'
import { apiError } from '../../../../../utils/errors'
import { adminEventActionSchema } from '../../../../../services/admin/validation'
import { adminCancelEvent } from '../../../../../services/events/events'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const auth = await requireAdmin(event)
    const id = getRouterParam(event, 'id')
    if (!id) throw apiError(404, 'NOT_FOUND')
    const body = await readBodyValidated(event, adminEventActionSchema)
    const result = await adminCancelEvent(database(), auth.user.id, id, body.reason ?? null)
    return ok({
      event: result.event,
      cancelledOccurrences: result.cancelledOccurrences,
      notifiedUsers: result.notifiedUsers,
    })
  }),
)
