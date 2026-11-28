/** POST /api/v1/conversations — start only with an existing shared context. */
import { database, handleApi, ok, readBodyValidated, requireAuth } from '../../../utils/http'
import { conversationCreateSchema } from '../../../services/communities/validation'
import { startConversation } from '../../../services/messaging/messages'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const auth = await requireAuth(event)
    const body = await readBodyValidated(event, conversationCreateSchema)
    setResponseStatus(event, 201)
    return ok(await startConversation(database(), auth.user.id, body.userId))
  }),
)
