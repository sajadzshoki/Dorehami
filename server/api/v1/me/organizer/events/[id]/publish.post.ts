/** POST /api/v1/me/organizer/events/:id/publish — draft → published (or review). */
import { getRouterParam } from 'h3'
import { database, handleApi, ok, requireAuth } from '../../../../../../utils/http'
import { apiError } from '../../../../../../utils/errors'
import { publishEvent } from '../../../../../../services/events/events'
import { requireOrganizer } from '../../../../../../services/organizer'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const auth = await requireAuth(event)
    const id = getRouterParam(event, 'id')
    if (!id) throw apiError(404, 'NOT_FOUND')
    const db = database()
    await requireOrganizer(db, auth.user.id)
    return ok(await publishEvent(db, auth.user.id, id))
  }),
)
