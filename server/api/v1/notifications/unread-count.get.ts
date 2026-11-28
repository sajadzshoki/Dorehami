/** GET /api/v1/notifications/unread-count — small badge endpoint. */
import { database, handleApi, ok, requireAuth } from '../../../utils/http'
import { countUnread } from '../../../services/notifications'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const auth = await requireAuth(event)
    setResponseHeader(event, 'cache-control', 'private, no-store')
    return ok({ unreadCount: await countUnread(database(), auth.user.id) })
  }),
)
