/**
 * POST /api/v1/me/password — set the optional password.
 *
 * Requires a live session (the OTP already proved the phone). Setting or
 * changing the credential revokes every other session; the current one survives
 * so the user is not signed out of the tab they are using.
 */
import { currentAuth, database, handleApi, ok, readBodyValidated } from '../../../utils/http'
import { passwordSetSchema } from '../../../services/auth/validation'
import { getSelf, setPassword } from '../../../services/auth/profile'
import { apiError } from '../../../utils/errors'
import { record } from '../../../services/audit'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const auth = await currentAuth(event)
    if (!auth) throw apiError(401, 'UNAUTHENTICATED')
    const body = (await readBodyValidated(event, passwordSetSchema)) as { password: string }
    const db = database()
    await setPassword(db, auth.user.id, body.password, auth.session.id)
    await record(db, {
      actorUserId: auth.user.id,
      action: 'auth.password.set',
      targetType: 'user',
      targetId: auth.user.id,
    })
    return ok(await getSelf(db, auth.user.id))
  }),
)
