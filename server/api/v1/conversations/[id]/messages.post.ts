/** POST /api/v1/conversations/:id/messages — participant sends; block stops writes. */
import { getRouterParam } from 'h3'
import { database, config, handleApi, ok, readBodyValidated, requireAuth } from '../../../../utils/http'
import { apiError } from '../../../../utils/errors'
import { messageCreateSchema } from '../../../../services/communities/validation'
import { sendMessage } from '../../../../services/messaging/messages'
import { enforceLimit } from '../../../../services/auth/rate-limit'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const auth = await requireAuth(event)
    const id = getRouterParam(event, 'id')
    if (!id) throw apiError(404, 'NOT_FOUND')
    const body = await readBodyValidated(event, messageCreateSchema)
    await enforceLimit(database(), config().sessionSecret as string, {
      bucket: 'message:send',
      key: auth.user.id,
      limit: 60,
      windowSeconds: 60,
    })
    setResponseStatus(event, 201)
    return ok({ message: await sendMessage(database(), auth.user.id, id, body.body) })
  }),
)
