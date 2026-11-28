/** GET /api/v1/push/subscriptions — this user's subscriptions; never returns keys. */
import { database, handleApi, ok, requireAuth } from '../../../../utils/http'
import { listPushSubscriptions } from '../../../../services/push/subscriptions'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const auth = await requireAuth(event)
    setResponseHeader(event, 'cache-control', 'private, no-store')
    return ok({ items: await listPushSubscriptions(database(), auth.user.id) })
  }),
)
