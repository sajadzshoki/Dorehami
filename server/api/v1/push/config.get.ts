/** GET /api/v1/push/config — the public VAPID key and whether push is enabled. */
import { config, handleApi, ok } from '../../../utils/http'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const current = config()
    setResponseHeader(event, 'cache-control', 'public, max-age=300')
    return ok({
      enabled: current.pushEnabled,
      publicKey: current.pushEnabled ? (current.vapidPublicKey ?? null) : null,
    })
  }),
)
