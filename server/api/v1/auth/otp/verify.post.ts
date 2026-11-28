/**
 * POST /api/v1/auth/otp/verify
 *
 * Body: `{ phone, code, locale? }`. On success a session is issued and the
 * `dorehami_session` cookie is set. The response says whether onboarding is
 * still required and whether a password exists; it never contains the token.
 */
import { getAppConfig } from '../../../../utils/config'
import {
  handleApi,
  ok,
  readBodyValidated,
  requestMeta,
  database,
  getSmsProvider,
  logger,
  startSession,
  ipHash,
} from '../../../../utils/http'
import { otpVerifySchema } from '../../../../services/auth/validation'
import { verifyOtp } from '../../../../services/auth/otp'
import { getBrandServerName } from '../../../../utils/brand'
import { getSelf } from '../../../../services/auth/profile'
import { record } from '../../../../services/audit'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const body = (await readBodyValidated(event, otpVerifySchema)) as {
      phone: string
      code: string
      locale?: 'fa' | 'en'
    }
    const meta = requestMeta(event)
    const config = getAppConfig()
    const locale = body.locale ?? meta.locale

    const result = await verifyOtp(
      {
        db: database(),
        config,
        sms: getSmsProvider(config),
        logger: logger(),
        brandName: getBrandServerName(locale),
      },
      { phone: body.phone, code: body.code, ip: meta.ip, locale },
    )

    const session = await startSession(event, result.userId)
    const user = await getSelf(database(), result.userId)

    await record(database(), {
      actorUserId: result.userId,
      action: 'auth.login',
      targetType: 'user',
      targetId: result.userId,
      metadata: { method: 'otp', isNewAccount: result.isNewAccount },
      ipHash: ipHash(meta, config),
    })

    return ok({ user, session: { expiresAt: session.expiresAt }, isNewAccount: result.isNewAccount })
  }),
)
