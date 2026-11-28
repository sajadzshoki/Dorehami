/** POST /api/v1/communities/:id/posts — active members only. */
import { getRouterParam } from 'h3'
import { config, database, handleApi, ok, readBodyValidated, requireAuth } from '../../../../../utils/http'
import { apiError } from '../../../../../utils/errors'
import { postCreateSchema } from '../../../../../services/communities/validation'
import { createPost } from '../../../../../services/communities/posts'
import { enforceLimit } from '../../../../../services/auth/rate-limit'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const auth = await requireAuth(event)
    const id = getRouterParam(event, 'id')
    if (!id) throw apiError(404, 'NOT_FOUND')
    const body = await readBodyValidated(event, postCreateSchema)
    await enforceLimit(database(), config().sessionSecret as string, {
      bucket: 'community:post',
      key: auth.user.id,
      limit: 20,
      windowSeconds: 3600,
    })
    setResponseStatus(event, 201)
    return ok({ post: await createPost(database(), auth.user.id, id, body.body) })
  }),
)
