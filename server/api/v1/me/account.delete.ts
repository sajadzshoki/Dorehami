/**
 * DELETE /api/v1/me/account — request deletion.
 *
 * Re-authentication is required by design:
 *  - if a password exists, it must be supplied (`401 PASSWORD_INVALID` otherwise);
 *  - an account without a password must verify a fresh OTP first
 *    (`POST /me/account/otp` then a `reauthenticated` flag on this call).
 * The deletion itself is a *request*: the account enters `deletion_pending`,
 * every session dies immediately, and login is blocked until anonymization.
 */
import { getAppConfig } from '../../../utils/config'
import { currentAuth, database, endSession, handleApi, ok, readBodyValidated } from '../../../utils/http'
import { apiError } from '../../../utils/errors'
import { accountDeleteSchema } from '../../../services/auth/validation'
import { requestAccountDeletion } from '../../../services/auth/profile'
import { verifyPassword } from '../../../utils/crypto'
import { DELETE_REAUTH_COOKIE, verifyDeleteMarker } from '../../../services/auth/deletion-marker'
import { users } from '../../../../db/schema'
import { eq } from 'drizzle-orm'
import { record } from '../../../services/audit'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const auth = await currentAuth(event)
    if (!auth) throw apiError(401, 'UNAUTHENTICATED')
    const body = (await readBodyValidated(event, accountDeleteSchema)) as {
      confirmation: 'delete'
      password?: string
    }
    const db = database()

    const rows = await db
      .select({ passwordHash: users.passwordHash })
      .from(users)
      .where(eq(users.id, auth.user.id))
      .limit(1)
    const stored = rows[0]?.passwordHash ?? null
    if (stored) {
      if (!body.password || !(await verifyPassword(body.password, stored))) throw apiError(401, 'PASSWORD_INVALID')
    } else {
      // No password: the OTP-verified, single-use marker set by
      // /me/account/otp is required. Absent it, refuse rather than accept a
      // cookie alone for an irreversible action.
      const marker = getCookie(event, DELETE_REAUTH_COOKIE)
      if (!verifyDeleteMarker(getAppConfig(), auth.user.id, marker)) throw apiError(401, 'UNAUTHENTICATED')
      deleteCookie(event, DELETE_REAUTH_COOKIE, { path: '/' })
    }

    const plan = await requestAccountDeletion(db, auth.user.id)
    await record(db, {
      actorUserId: auth.user.id,
      action: 'user.deletion_requested',
      targetType: 'user',
      targetId: auth.user.id,
    })
    // Every session was revoked inside the transaction; the cookie is now dead.
    await endSession(event, 'account_deletion_requested')
    return ok(plan)
  }),
)
