/**
 * DELETE /api/v1/me/registrations/:id — the user cancels their own registration.
 *
 * Ownership is checked against the row, not the URL; a second call is idempotent
 * (`200` with status `cancelled_by_user`) while a registration cancelled by the
 * organizer is a `409` — the attendee must not be told their own action undid it.
 */
import { getRouterParam } from 'h3'
import { database, handleApi, ok, requireAuth } from '../../../../utils/http'
import { apiError } from '../../../../utils/errors'
import { cancelRegistration } from '../../../../services/events/registration'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const auth = await requireAuth(event)
    const id = getRouterParam(event, 'id')
    if (!id) throw apiError(404, 'NOT_FOUND')
    return ok(await cancelRegistration(database(), auth.user.id, id))
  }),
)
