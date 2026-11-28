/** GET /api/v1/conversations/:id — participants only; marks incoming messages read. */
import { getRouterParam, getQuery, setResponseHeader } from 'h3'
import { database, handleApi, ok, requireAuth } from '../../../utils/http'
import { apiError } from '../../../utils/errors'
import { listMessages } from '../../../services/messaging/messages'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const auth = await requireAuth(event)
    const id = getRouterParam(event, 'id')
    if (!id) throw apiError(404, 'NOT_FOUND')
    const query = getQuery(event)
    const limit = typeof query.limit === 'string' ? Number(query.limit) : 50
    const before = typeof query.before === 'string' ? query.before : undefined
    setResponseHeader(event, 'cache-control', 'private, no-store')
    return ok(await listMessages(database(), auth.user.id, id, { before, limit }))
  }),
)
