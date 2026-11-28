/**
 * POST /api/v1/auth/otp/request
 *
 * Body: `{ phone, locale? }`. Rate-limited per phone and per IP before anything
 * is sent; a provider failure is `502 PROVIDER_UNAVAILABLE`, never a success.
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
  ipHash,
} from '../../../../utils/http'
import { otpRequestSchema } from '../../../../services/auth/validation'
import { requestOtp } from '../../../../services/auth/otp'
import { getBrandServerName } from '../../../../utils/brand'
import { record } from '../../../../services/audit'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const body = (await readBodyValidated(event, otpRequestSchema)) as { phone: string; locale?: 'fa' | 'en' }
    const meta = requestMeta(event)
    const config = getAppConfig()
    const locale = body.locale ?? meta.locale

    const result = await requestOtp(
      {
        db: database(),
        config,
        sms: getSmsProvider(config),
        logger: logger(),
        brandName: getBrandServerName(locale),
      },
      { phone: body.phone, ip: meta.ip, locale },
    )

    await record(database(), {
      action: 'auth.otp.requested',
      targetType: 'phone',
      // Neither the number nor a derived IP identifier is written here: the
      // admin audit view must not become a way to correlate sign-in attempts.
      targetId: null,
      metadata: { locale },
      ipHash: ipHash(meta),
    })

    setResponseStatus(event, 202)
    return ok(result)
  }),
)
