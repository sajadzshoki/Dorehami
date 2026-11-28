/**
 * GET /api/v1/auth/session — who am I?
 *
 * Always 200: `{ authenticated: false }` is a normal state for a public page, not
 * an error. The client uses it to decide between the account shell and sign-in
 * without a 401 in the console on every anonymous page load.
 */
import { currentAuth, database, handleApi, ok } from '../../../utils/http'
import { getSelf } from '../../../services/auth/profile'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const auth = await currentAuth(event)
    if (!auth) return ok({ authenticated: false as const })
    return ok({ authenticated: true as const, user: await getSelf(database(), auth.user.id) })
  }),
)
