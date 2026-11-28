/** POST /api/v1/admin/organizers/:id/suspend — capability suspension only. */
import { getRouterParam } from 'h3'
import { database, handleApi, ok, readBodyValidated, requireAdmin } from '../../../../../utils/http'
import { apiError } from '../../../../../utils/errors'
import { organizerSuspendSchema } from '../../../../../services/admin/validation'
import { suspendOrganizerCapability } from '../../../../../services/organizer'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const auth = await requireAdmin(event)
    const id = getRouterParam(event, 'id')
    if (!id) throw apiError(404, 'NOT_FOUND')
    const body = await readBodyValidated(event, organizerSuspendSchema)
    await suspendOrganizerCapability(database(), auth.user.id, id, body.reason)
    return ok({ suspended: true })
  }),
)
