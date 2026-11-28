/**
 * POST /api/v1/admin/events/:id/review — publish or reject a pending event.
 *
 * The only admin power in this phase, and the only path out of `pending_review`.
 * Admin capability is read from `users.is_platform_admin`, never from the body.
 */
import { getRouterParam } from 'h3'
import { database, handleApi, ok, readBodyValidated, requireAdmin } from '../../../../../utils/http'
import { apiError } from '../../../../../utils/errors'
import { reviewSchema } from '../../../../../services/events/validation'
import { reviewEvent } from '../../../../../services/events/events'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const auth = await requireAdmin(event)
    const id = getRouterParam(event, 'id')
    if (!id) throw apiError(404, 'NOT_FOUND')
    const body = (await readBodyValidated(event, reviewSchema)) as {
      decision: 'approve' | 'reject'
      reason?: string
    }
    return ok(await reviewEvent(database(), auth.user.id, id, body.decision, body.reason ?? null))
  }),
)
