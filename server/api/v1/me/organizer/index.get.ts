/** GET /api/v1/me/organizer — the acting user's organizer capability, if any. */
import { database, handleApi, ok, requireAuth } from '../../../../utils/http'
import { getOrganizerProfile } from '../../../../services/organizer'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const auth = await requireAuth(event)
    setResponseHeader(event, 'cache-control', 'private, no-store')
    return ok({ profile: await getOrganizerProfile(database(), auth.user.id) })
  }),
)
