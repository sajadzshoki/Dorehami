/** GET /api/v1/me/notification-preferences — all types, with defaults applied. */
import { database, handleApi, ok, requireAuth } from '../../../../utils/http'
import { getNotificationPreferences } from '../../../../services/notifications'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const auth = await requireAuth(event)
    setResponseHeader(event, 'cache-control', 'private, no-store')
    return ok({ preferences: await getNotificationPreferences(database(), auth.user.id) })
  }),
)
