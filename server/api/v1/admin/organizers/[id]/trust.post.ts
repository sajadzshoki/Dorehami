/** POST /api/v1/admin/organizers/:id/trust — promote/demote publication trust. */
import { getRouterParam } from 'h3'
import { database, handleApi, ok, readBodyValidated, requireAdmin } from '../../../../../utils/http'
import { apiError } from '../../../../../utils/errors'
import { organizerTrustSchema } from '../../../../../services/admin/validation'
import { setOrganizerTrust } from '../../../../../services/organizer'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const auth = await requireAdmin(event)
    const id = getRouterParam(event, 'id')
    if (!id) throw apiError(404, 'NOT_FOUND')
    const body = await readBodyValidated(event, organizerTrustSchema)
    await setOrganizerTrust(database(), auth.user.id, id, body.trustLevel)
    return ok({ trustLevel: body.trustLevel })
  }),
)
