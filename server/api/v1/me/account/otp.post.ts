/**
 * POST /api/v1/me/account/otp — step one of deleting a password-less account.
 *
 * Deliberately *not* a general-purpose OTP endpoint: it only issues an
 * `account_deletion` challenge for the signed-in user's own number, and it never
 * creates an account. Verifying the code sets a short-lived, httpOnly marker
 * cookie that `DELETE /me/account` requires.
 */
import { currentAuth, database, getSmsProvider, handleApi, logger, ok, requestMeta } from '../../../../utils/http'
import { apiError } from '../../../../utils/errors'
import { getAppConfig } from '../../../../utils/config'
import { requestOtp } from '../../../../services/auth/otp'
import { getBrandServerName } from '../../../../utils/brand'
import { users } from '../../../../../db/schema'
import { eq } from 'drizzle-orm'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const auth = await currentAuth(event)
    if (!auth) throw apiError(401, 'UNAUTHENTICATED')
    const db = database()
    const rows = await db.select({ phone: users.phone }).from(users).where(eq(users.id, auth.user.id)).limit(1)
    const phone = rows[0]?.phone
    if (!phone) throw apiError(409, 'INVALID_STATE_TRANSITION')

    const meta = requestMeta(event)
    const config = getAppConfig()
    const result = await requestOtp(
      { db, config, sms: getSmsProvider(config), logger: logger(), brandName: getBrandServerName(meta.locale) },
      { phone, purpose: 'account_deletion', ip: meta.ip, locale: meta.locale },
    )
    return ok({ phone: result.phone, expiresAt: result.expiresAt, resendAfter: result.resendAfter })
  }),
)
