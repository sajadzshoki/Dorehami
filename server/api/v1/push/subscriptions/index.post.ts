/** POST /api/v1/push/subscriptions — register this browser's PushSubscription. */
import { config, database, handleApi, ok, readBodyValidated, requireAuth } from '../../../../utils/http'
import { apiError } from '../../../../utils/errors'
import { enforceLimit } from '../../../../services/auth/rate-limit'
import { pushSubscriptionSchema } from '../../../../services/notification-validation'
import { savePushSubscription } from '../../../../services/push/subscriptions'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const auth = await requireAuth(event)
    const current = config()
    if (!current.pushEnabled || !current.sessionSecret) {
      throw apiError(503, 'SERVICE_UNAVAILABLE', { reason: 'push_not_configured' })
    }
    const body = (await readBodyValidated(event, pushSubscriptionSchema)) as {
      endpoint: string
      keys: { p256dh: string; auth: string }
    }
    await enforceLimit(database(), current.sessionSecret, {
      bucket: 'push:subscription',
      key: auth.user.id,
      limit: 30,
      windowSeconds: 3600,
    })
    const result = await savePushSubscription(database(), auth.user.id, body)
    setResponseStatus(event, result.created ? 201 : 200)
    return ok({ subscribed: true })
  }),
)
