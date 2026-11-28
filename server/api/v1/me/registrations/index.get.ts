/** GET /api/v1/me/registrations — the acting user's registrations, upcoming first. */
import { database, handleApi, ok, requireAuth } from '../../../../utils/http'
import { listMyRegistrations } from '../../../../services/events/registration'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const auth = await requireAuth(event)
    setResponseHeader(event, 'cache-control', 'private, no-store')
    return ok({ items: await listMyRegistrations(database(), auth.user.id) })
  }),
)
