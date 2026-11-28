/** GET /api/v1/admin/taxonomy — categories and cities with usage counts. */
import { database, handleApi, ok, requireAdmin } from '../../../utils/http'
import { listCategories, listCities } from '../../../services/admin/taxonomy'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    await requireAdmin(event)
    const db = database()
    const [categories, cities] = await Promise.all([listCategories(db), listCities(db)])
    return ok({ categories, cities })
  }),
)
