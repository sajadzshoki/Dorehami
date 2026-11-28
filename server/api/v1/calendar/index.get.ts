/** GET /api/v1/calendar — public occurrences grouped by local date. */
import { database, handleApi, ok, readQueryValidated } from '../../../utils/http'
import { calendarQuerySchema } from '../../../services/events/validation'
import { calendarRange } from '../../../services/events/discovery'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const query = readQueryValidated(event, calendarQuerySchema) as {
      from?: string
      to?: string
      timezone?: string
      category?: string[]
      city?: string[]
    }
    const result = await calendarRange(database(), {
      from: query.from,
      to: query.to,
      timezone: query.timezone,
      categories: query.category,
      cities: query.city,
    })
    setResponseHeader(event, 'cache-control', 'public, max-age=60')
    return ok(result)
  }),
)
