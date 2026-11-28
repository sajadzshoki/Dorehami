/** PATCH /api/v1/comments/:id — author edit. */
import { getRouterParam } from 'h3'
import { database, handleApi, ok, readBodyValidated, requireAuth } from '../../../utils/http'
import { apiError } from '../../../utils/errors'
import { postUpdateSchema } from '../../../services/communities/validation'
import { editComment } from '../../../services/communities/posts'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const auth = await requireAuth(event)
    const id = getRouterParam(event, 'id')
    if (!id) throw apiError(404, 'NOT_FOUND')
    const body = await readBodyValidated(event, postUpdateSchema)
    return ok({ comment: await editComment(database(), auth.user.id, id, body.body) })
  }),
)
