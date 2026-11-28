/** GET /api/v1/notifications — the acting user's in-app notifications. */
import { getQuery } from 'h3'
import { database, handleApi, ok, requireAuth } from '../../../utils/http'
import { countUnread, listNotifications } from '../../../services/notifications'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const auth = await requireAuth(event)
    const query = getQuery(event)
    const limit = typeof query.limit === 'string' ? Number(query.limit) : 50
    setResponseHeader(event, 'cache-control', 'private, no-store')
    const [items, unreadCount] = await Promise.all([
      listNotifications(database(), auth.user.id, Number.isFinite(limit) ? limit : 50),
      countUnread(database(), auth.user.id),
    ])
    return ok({ items, unreadCount })
  }),
)
