/**
 * GET /api/v1/me — the acting user's own record.
 *
 * The id comes from the session, never from the request. There is no
 * `/users/:id` route in this phase that returns private data.
 */
import { currentAuth, database, handleApi, ok } from '../../../utils/http'
import { getSelf } from '../../../services/auth/profile'
import { apiError } from '../../../utils/errors'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const auth = await currentAuth(event)
    if (!auth) throw apiError(401, 'UNAUTHENTICATED')
    return ok(await getSelf(database(), auth.user.id))
  }),
)
