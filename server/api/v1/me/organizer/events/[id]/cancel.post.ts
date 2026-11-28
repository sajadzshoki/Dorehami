/**
 * POST /api/v1/me/organizer/events/:id/cancel — cancel every upcoming occurrence.
 *
 * Cancelling an event never deletes it: registrants keep the page (with the
 * reason) and their registration rows remain for history.
 */
import { getRouterParam } from 'h3'
import { database, handleApi, ok, readBodyValidated, requireAuth } from '../../../../../../utils/http'
import { apiError } from '../../../../../../utils/errors'
import { cancelSchema } from '../../../../../../services/events/validation'
import { cancelEvent } from '../../../../../../services/events/events'
import { requireOrganizer } from '../../../../../../services/organizer'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const auth = await requireAuth(event)
    const id = getRouterParam(event, 'id')
    if (!id) throw apiError(404, 'NOT_FOUND')
    const db = database()
    await requireOrganizer(db, auth.user.id)
    const body = (await readBodyValidated(event, cancelSchema)) as { reason?: string | null }
    return ok(await cancelEvent(db, auth.user.id, id, body.reason ?? null))
  }),
)
