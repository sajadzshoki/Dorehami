/** GET /api/v1/me/organizer/events/:id — one owned event with private fields. */
import { getRouterParam } from 'h3'
import { database, handleApi, ok, requireAuth } from '../../../../../utils/http'
import { apiError } from '../../../../../utils/errors'
import { getOrganizerEvent } from '../../../../../services/events/events'
import { requireOrganizer } from '../../../../../services/organizer'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const auth = await requireAuth(event)
    const id = getRouterParam(event, 'id')
    if (!id) throw apiError(404, 'NOT_FOUND')
    const db = database()
    await requireOrganizer(db, auth.user.id)
    setResponseHeader(event, 'cache-control', 'private, no-store')
    return ok(await getOrganizerEvent(db, auth.user.id, id))
  }),
)
