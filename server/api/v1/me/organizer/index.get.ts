/** GET /api/v1/me/organizer — the acting user's organizer capability, if any. */
import { database, handleApi, ok, requireAuth } from '../../../../utils/http'
import { getOrganizerProfile } from '../../../../services/organizer'
import { organizerWorkspaceCounts } from '../../../../services/events/workspace'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const auth = await requireAuth(event)
    setResponseHeader(event, 'cache-control', 'private, no-store')
    const db = database()
    const profile = await getOrganizerProfile(db, auth.user.id)
    return ok({
      profile,
      counts: profile
        ? await organizerWorkspaceCounts(db, auth.user.id)
        : { events: 0, communities: 0, upcomingRegistrations: 0 },
    })
  }),
)
