/**
 * POST /api/v1/me/account/verify — step two: prove the phone for deletion.
 *
 * The OTP is consumed and a 10-minute, HMAC-signed, httpOnly marker is set. This
 * route never issues a session: a new login session here would defeat the point.
 */
import {
  currentAuth,
  database,
  getSmsProvider,
  handleApi,
  logger,
  ok,
  readBodyValidated,
  requestMeta,
} from '../../../../utils/http'
import { apiError } from '../../../../utils/errors'
import { getAppConfig } from '../../../../utils/config'
import { verifyOtp } from '../../../../services/auth/otp'
import { getBrandServerName } from '../../../../utils/brand'
import { otpCodeSchema } from '../../../../services/auth/validation'
import { DELETE_REAUTH_COOKIE, signDeleteMarker } from '../../../../services/auth/deletion-marker'
import { users } from '../../../../../db/schema'
import { eq } from 'drizzle-orm'
import { z } from 'zod'

const schema = z.object({ code: otpCodeSchema }).strict()

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const auth = await currentAuth(event)
    if (!auth) throw apiError(401, 'UNAUTHENTICATED')
    const body = (await readBodyValidated(event, schema)) as { code: string }
    const db = database()
    const rows = await db.select({ phone: users.phone }).from(users).where(eq(users.id, auth.user.id)).limit(1)
    const phone = rows[0]?.phone
    if (!phone) throw apiError(409, 'INVALID_STATE_TRANSITION')

    const meta = requestMeta(event)
    const config = getAppConfig()
    const verified = await verifyOtp(
      { db, config, sms: getSmsProvider(config), logger: logger(), brandName: getBrandServerName(meta.locale) },
      { phone, code: body.code, purpose: 'account_deletion', ip: meta.ip, locale: meta.locale },
    )
    if (verified.userId !== auth.user.id) throw apiError(401, 'OTP_INVALID')

    const marker = signDeleteMarker(config, auth.user.id)
    setCookie(event, DELETE_REAUTH_COOKIE, marker.value, {
      httpOnly: true,
      secure: config.environment === 'production',
      sameSite: 'strict',
      path: '/',
      maxAge: marker.maxAge,
    })
    logger().info({ event: 'auth.deletion.reauthenticated' }, 'deletion re-auth')
    // The marker itself is the proof; the payload only tells the client where to
    // go next. The code that authorised it is already consumed.
    return ok({ reauthenticated: true })
  }),
)
