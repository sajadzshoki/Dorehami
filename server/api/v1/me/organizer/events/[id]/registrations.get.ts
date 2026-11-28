/**
 * GET /api/v1/me/organizer/events/:id/registrations — owner-only registration
 * overview. Names are filtered by each attendee's privacy setting; no phones.
 */
import { getRouterParam } from 'h3'
import { database, handleApi, ok, requireAuth } from '../../../../../../utils/http'
import { apiError } from '../../../../../../utils/errors'
import { requireOrganizer } from '../../../../../../services/organizer'
import { getOrganizerRegistrationOverview } from '../../../../../../services/events/workspace'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const auth = await requireAuth(event)
    const id = getRouterParam(event, 'id')
    if (!id) throw apiError(404, 'NOT_FOUND')
    const db = database()
    await requireOrganizer(db, auth.user.id)
    setResponseHeader(event, 'cache-control', 'private, no-store')
    return ok(await getOrganizerRegistrationOverview(db, auth.user.id, id))
  }),
)
