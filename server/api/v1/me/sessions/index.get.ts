/**
 * GET /api/v1/me/sessions — the caller's own live sessions.
 *
 * Only rows belonging to the session's user are returned, and the shape carries
 * no IP and no token.
 */
import { currentAuth, database, handleApi, ok } from '../../../../utils/http'
import { listSessions } from '../../../../services/auth/sessions'
import { apiError } from '../../../../utils/errors'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const auth = await currentAuth(event)
    if (!auth) throw apiError(401, 'UNAUTHENTICATED')
    return ok(await listSessions(database(), auth.user.id, auth.session.id))
  }),
)
