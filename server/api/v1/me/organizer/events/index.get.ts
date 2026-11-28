/** GET /api/v1/me/organizer/events — the organizer's own events, drafts included. */
import { database, handleApi, ok, requireAuth } from '../../../../../utils/http'
import { requireOrganizer } from '../../../../../services/organizer'
import { listOrganizerEvents } from '../../../../../services/events/events'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const auth = await requireAuth(event)
    const db = database()
    await requireOrganizer(db, auth.user.id)
    const items = await listOrganizerEvents(db, auth.user.id)
    setResponseHeader(event, 'cache-control', 'private, no-store')
    return ok({ items })
  }),
)
