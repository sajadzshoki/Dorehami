/**
 * PATCH /api/v1/me/password — change the password with the current one.
 */
import { currentAuth, database, handleApi, ok, readBodyValidated } from '../../../utils/http'
import { passwordChangeSchema } from '../../../services/auth/validation'
import { changePassword, getSelf } from '../../../services/auth/profile'
import { apiError } from '../../../utils/errors'
import { record } from '../../../services/audit'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const auth = await currentAuth(event)
    if (!auth) throw apiError(401, 'UNAUTHENTICATED')
    const body = (await readBodyValidated(event, passwordChangeSchema)) as {
      currentPassword: string
      newPassword: string
    }
    const db = database()
    await changePassword(db, auth.user.id, body.currentPassword, body.newPassword, auth.session.id)
    await record(db, {
      actorUserId: auth.user.id,
      action: 'auth.password.changed',
      targetType: 'user',
      targetId: auth.user.id,
    })
    return ok(await getSelf(db, auth.user.id))
  }),
)
