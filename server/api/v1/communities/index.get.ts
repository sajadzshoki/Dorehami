/** GET /api/v1/communities — public discovery. */
import { currentAuth, database, handleApi, ok, readQueryValidated } from '../../../utils/http'
import { communityListQuerySchema } from '../../../services/communities/validation'
import { discoverCommunities } from '../../../services/communities/communities'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const query = readQueryValidated(event, communityListQuerySchema)
    const auth = await currentAuth(event)
    const result = await discoverCommunities(
      database(),
      {
        q: query.q,
        category: query.category,
        city: query.city,
        sort: query.sort,
        page: query.page,
        pageSize: query.pageSize,
      },
      auth?.user.id,
    )
    if (!auth) setResponseHeader(event, 'cache-control', 'public, max-age=60, stale-while-revalidate=300')
    return ok(result)
  }),
)
