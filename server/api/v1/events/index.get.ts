/**
 * GET /api/v1/events — public discovery.
 *
 * Anonymous access is the normal case (SEO landing pages call the same service
 * through SSR). Filters are validated against the taxonomy by the service; an
 * unknown category yields an empty result set rather than silently dropping the
 * filter.
 */
import { currentAuth, database, handleApi, ok, readQueryValidated } from '../../../utils/http'
import { discoveryQuerySchema, type DiscoveryQuery } from '../../../services/events/validation'
import { discoverEvents } from '../../../services/events/discovery'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const query = readQueryValidated(event, discoveryQuerySchema) as DiscoveryQuery
    const auth = await currentAuth(event)
    const result = await discoverEvents(
      database(),
      {
        q: query.q,
        categories: query.category,
        cities: query.city,
        formats: query.format,
        from: query.from,
        to: query.to,
        timezone: query.timezone,
        sort: query.sort,
        page: query.page,
        pageSize: query.pageSize,
      },
      new Date(),
      auth?.user.id,
    )
    if (!auth) setResponseHeader(event, 'cache-control', 'public, max-age=60, stale-while-revalidate=300')
    return ok(result)
  }),
)
