/** POST /api/v1/me/organizer/verification — request a human verification decision. */
import { database, handleApi, ok, requireAuth } from '../../../../utils/http'
import { requestOrganizerVerification } from '../../../../services/organizer'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const auth = await requireAuth(event)
    return ok({ profile: await requestOrganizerVerification(database(), auth.user.id) })
  }),
)
