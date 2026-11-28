/** POST /api/v1/posts/:id/comments — active members; one nesting level. */
import { getRouterParam } from 'h3'
import { config, database, handleApi, ok, readBodyValidated, requireAuth } from '../../../../utils/http'
import { apiError } from '../../../../utils/errors'
import { commentCreateSchema } from '../../../../services/communities/validation'
import { createComment } from '../../../../services/communities/posts'
import { enforceLimit } from '../../../../services/auth/rate-limit'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const auth = await requireAuth(event)
    const id = getRouterParam(event, 'id')
    if (!id) throw apiError(404, 'NOT_FOUND')
    const body = await readBodyValidated(event, commentCreateSchema)
    await enforceLimit(database(), config().sessionSecret as string, {
      bucket: 'community:comment',
      key: auth.user.id,
      limit: 60,
      windowSeconds: 3600,
    })
    setResponseStatus(event, 201)
    return ok({
      comment: await createComment(database(), auth.user.id, id, body.body, body.parentCommentId),
    })
  }),
)
