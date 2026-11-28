/**
 * GET /api/dev/sms/last?phone=… — development-only OTP inspection.
 *
 * This exists so a developer can finish the flow locally without reading process
 * logs (which must never contain a code). It refuses every request when the
 * process is not in `development`, and production never reaches the mock
 * provider at all (`parseConfig` rejects `SMS_PROVIDER=mock`, `getSmsProvider`
 * throws without a real key), so there is nothing for it to reveal there.
 */
import { getAppConfig } from '../../../utils/config'
import { getMockSmsProvider, handleApi, ok } from '../../../utils/http'
import { apiError } from '../../../utils/errors'
import { normalizePhone } from '../../../services/auth/phone'

export default defineEventHandler((event) =>
  handleApi(event, async () => {
    const config = getAppConfig()
    if (config.environment !== 'development') throw apiError(404, 'NOT_FOUND')

    const query = getQuery(event)
    const raw = typeof query.phone === 'string' ? query.phone : ''
    const phone = normalizePhone(raw)
    if (!phone) throw apiError(400, 'VALIDATION_FAILED', { fields: { phone: 'invalid_phone' } })

    const provider = getMockSmsProvider()
    const delivery = provider?.lastFor(phone)
    if (!delivery) throw apiError(404, 'NOT_FOUND')

    return ok({ code: delivery.code, phone: delivery.phone })
  }),
)
