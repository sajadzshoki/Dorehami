/** POST /api/v1/admin/events/:id/unpublish — audited removal from discovery. */
import { getRouterParam } from 'h3'
import { database, handleApi, ok, readBodyValidated, requireAdmin } from '../../../../../utils/http'
import { apiError } from '../../../../../utils/errors'
import { adminEventActionSchema } from '../../../../../services/admin/validation'
import { adminUnpublishEvent } from '../../../../../services/events/events'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const auth = await requireAdmin(event)
    const id = getRouterParam(event, 'id')
    if (!id) throw apiError(404, 'NOT_FOUND')
    const body = await readBodyValidated(event, adminEventActionSchema)
    return ok({ event: await adminUnpublishEvent(database(), auth.user.id, id, body.reason ?? null) })
  }),
)
