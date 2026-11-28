/**
 * POST /api/v1/auth/logout
 *
 * Revokes the server-side session first, then clears the cookie. Replaying the
 * old token afterwards fails the `revoked_at is null` predicate, so this is a
 * real logout and not a client-side illusion (T-03).
 */
import { getAppConfig } from '../../../utils/config'
import { currentAuth, database, endSession, handleApi, ipHash, ok, requestMeta } from '../../../utils/http'
import { revokeSession } from '../../../services/auth/sessions'
import { record } from '../../../services/audit'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const auth = await currentAuth(event)
    if (auth) {
      await revokeSession(database(), auth.session.id, 'logout')
      await record(database(), {
        actorUserId: auth.user.id,
        action: 'auth.logout',
        targetType: 'user',
        targetId: auth.user.id,
        ipHash: ipHash(requestMeta(event), getAppConfig()),
      })
    }
    await endSession(event, 'logout')
    return ok({ signedOut: true })
  }),
)
