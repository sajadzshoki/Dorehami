/**
 * POST /api/v1/auth/logout-all — end every session, including this one.
 */
import { currentAuth, database, endSession, handleApi, ok } from '../../../utils/http'
import { revokeAllSessions } from '../../../services/auth/sessions'
import { record } from '../../../services/audit'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const auth = await currentAuth(event)
    if (auth) {
      const revoked = await revokeAllSessions(database(), auth.user.id, 'logout_all')
      await record(database(), {
        actorUserId: auth.user.id,
        action: 'auth.logout_all',
        targetType: 'user',
        targetId: auth.user.id,
        metadata: { revoked },
      })
    }
    await endSession(event, 'logout_all')
    return ok({ signedOut: true })
  }),
)
