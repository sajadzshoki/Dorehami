/** DELETE /api/v1/push/subscriptions?endpoint=… — revoke this browser's subscription. */
import { getQuery } from 'h3'
import { database, handleApi, ok, requireAuth } from '../../../../utils/http'
import { apiError } from '../../../../utils/errors'
import { revokePushSubscription } from '../../../../services/push/subscriptions'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const auth = await requireAuth(event)
    const endpoint = getQuery(event).endpoint
    if (typeof endpoint !== 'string' || endpoint.length > 2048 || !endpoint.startsWith('https://')) {
      throw apiError(400, 'VALIDATION_FAILED', { fields: { endpoint: 'invalid' } })
    }
    return ok({ revoked: await revokePushSubscription(database(), auth.user.id, endpoint) })
  }),
)
