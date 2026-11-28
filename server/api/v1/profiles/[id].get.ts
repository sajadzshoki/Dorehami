/**
 * GET /api/v1/profiles/:id — another user's public profile.
 *
 * Requires a session: even a `public` profile is not exposed to anonymous
 * crawlers in this phase, and attendance-scoped visibility (Phase 4) needs an
 * identity to compare against. `hidden` and `participants-only` answer 404 so the
 * endpoint does not confirm that an account exists either.
 */
import { currentAuth, database, handleApi, ok } from '../../../utils/http'
import { apiError } from '../../../utils/errors'
import { getPublicProfile } from '../../../services/auth/profile'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const auth = await currentAuth(event)
    if (!auth) throw apiError(401, 'UNAUTHENTICATED')
    const id = getRouterParam(event, 'id')
    if (!id || !/^[0-9a-f-]{36}$/i.test(id)) throw apiError(404, 'NOT_FOUND')
    const profile = await getPublicProfile(database(), id, auth.user.id)
    if (!profile) throw apiError(404, 'NOT_FOUND')
    return ok(profile)
  }),
)
