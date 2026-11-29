/**
 * GET /api/dev/status — development-only UI hints.
 *
 * Never registered in a production UX and returns 404 when the process is not in
 * `development`. The OTP code is shown only when the explicit development bypass
 * is active; it is never placed in `runtimeConfig.public` or a client bundle.
 */
import { getAppConfig } from '../../utils/config'
import { handleApi, ok } from '../../utils/http'
import { apiError } from '../../utils/errors'

export default defineEventHandler((event) =>
  handleApi(event, async () => {
    const config = getAppConfig()
    if (config.environment !== 'development') throw apiError(404, 'NOT_FOUND')

    setResponseHeader(event, 'cache-control', 'no-store')
    return ok({
      environment: config.environment,
      mockData: config.devMockData,
      devOtpEnabled: config.devOtpEnabled,
      ...(config.devOtpEnabled && config.devOtpCode ? { code: config.devOtpCode } : {}),
      ...(config.devDemoPhone ? { demoPhone: config.devDemoPhone } : {}),
    })
  }),
)
