/** GET /api/v1/conversations — the caller's own conversations. */
import { database, handleApi, ok, requireAuth } from '../../../utils/http'
import { listConversations } from '../../../services/messaging/messages'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const auth = await requireAuth(event)
    setResponseHeader(event, 'cache-control', 'private, no-store')
    return ok({ conversations: await listConversations(database(), auth.user.id) })
  }),
)
