/** GET /api/v1/communities/:id/posts — public feed of published posts. */
import { getRouterParam, getQuery } from 'h3'
import { currentAuth, database, handleApi, ok } from '../../../../../utils/http'
import { apiError } from '../../../../../utils/errors'
import { listPosts } from '../../../../../services/communities/posts'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const id = getRouterParam(event, 'id')
    if (!id) throw apiError(404, 'NOT_FOUND')
    const query = getQuery(event)
    const page = typeof query.page === 'string' ? Number(query.page) : 1
    const pageSize = typeof query.pageSize === 'string' ? Number(query.pageSize) : 20
    const auth = await currentAuth(event)
    return ok(
      await listPosts(
        database(),
        id,
        auth?.user.id,
        Number.isFinite(page) ? page : 1,
        Number.isFinite(pageSize) ? pageSize : 20,
      ),
    )
  }),
)
