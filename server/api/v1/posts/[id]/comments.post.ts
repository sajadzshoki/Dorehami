/** POST /api/v1/posts/:id/comments — active members; one nesting level. */
import { getRouterParam } from 'h3'
import { database, handleApi, ok, readBodyValidated, requireAuth } from '../../../../utils/http'
import { apiError } from '../../../../utils/errors'
import { commentCreateSchema } from '../../../../services/communities/validation'
import { createComment } from '../../../../services/communities/posts'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const auth = await requireAuth(event)
    const id = getRouterParam(event, 'id')
    if (!id) throw apiError(404, 'NOT_FOUND')
    const body = await readBodyValidated(event, commentCreateSchema)
    setResponseStatus(event, 201)
    return ok({
      comment: await createComment(database(), auth.user.id, id, body.body, body.parentCommentId),
    })
  }),
)
