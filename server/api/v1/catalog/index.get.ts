/**
 * GET /api/v1/catalog — the cities and categories the onboarding form offers.
 *
 * Public on purpose: it is reference data, contains no personal data, and the
 * sign-in screen needs the city list before a session exists.
 */
import { database, handleApi, ok } from '../../../utils/http'
import { listCategories, listCities } from '../../../services/catalog'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const db = database()
    const [cities, categories] = await Promise.all([listCities(db), listCategories(db)])
    setResponseHeader(event, 'cache-control', 'public, max-age=300')
    return ok({ cities, categories })
  }),
)
