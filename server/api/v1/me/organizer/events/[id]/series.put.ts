/** PUT /api/v1/me/organizer/events/:id/series — change the recurrence rule. */
import { getRouterParam } from 'h3'
import { database, handleApi, ok, readBodyValidated, requireAuth } from '../../../../../../utils/http'
import { apiError } from '../../../../../../utils/errors'
import { seriesUpdateSchema, type SeriesUpdateInput } from '../../../../../../services/events/validation'
import { updateSeries } from '../../../../../../services/events/events'
import { requireOrganizer } from '../../../../../../services/organizer'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const auth = await requireAuth(event)
    const id = getRouterParam(event, 'id')
    if (!id) throw apiError(404, 'NOT_FOUND')
    const db = database()
    await requireOrganizer(db, auth.user.id)
    const body = (await readBodyValidated(event, seriesUpdateSchema)) as SeriesUpdateInput
    return ok(await updateSeries(db, auth.user.id, id, body))
  }),
)
