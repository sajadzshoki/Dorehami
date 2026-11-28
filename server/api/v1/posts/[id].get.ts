/** GET /api/v1/posts/:id — post + comments, authorization filtered. */
import { getRouterParam } from 'h3'
import { currentAuth, database, handleApi, ok } from '../../../utils/http'
import { apiError } from '../../../utils/errors'
import { getPostDetail } from '../../../services/communities/posts'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const id = getRouterParam(event, 'id')
    if (!id) throw apiError(404, 'NOT_FOUND')
    const auth = await currentAuth(event)
    return ok({ post: await getPostDetail(database(), id, auth?.user.id) })
  }),
)
