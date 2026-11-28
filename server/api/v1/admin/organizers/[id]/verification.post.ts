/** POST /api/v1/admin/organizers/:id/verification — verify or reject. */
import { getRouterParam } from 'h3'
import { database, handleApi, ok, readBodyValidated, requireAdmin } from '../../../../../utils/http'
import { apiError } from '../../../../../utils/errors'
import { organizerVerificationSchema } from '../../../../../services/admin/validation'
import { setOrganizerVerification } from '../../../../../services/organizer'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const auth = await requireAdmin(event)
    const id = getRouterParam(event, 'id')
    if (!id) throw apiError(404, 'NOT_FOUND')
    const body = await readBodyValidated(event, organizerVerificationSchema)
    return ok({
      profile: await setOrganizerVerification(database(), auth.user.id, id, body.decision, body.note ?? null),
    })
  }),
)
