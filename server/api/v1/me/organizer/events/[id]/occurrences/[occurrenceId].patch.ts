/** PATCH /api/v1/me/organizer/events/:id/occurrences/:occurrenceId — edit one session. */
import { getRouterParam } from 'h3'
import { database, handleApi, ok, readBodyValidated, requireAuth } from '../../../../../../../utils/http'
import { apiError } from '../../../../../../../utils/errors'
import { occurrenceUpdateSchema, type OccurrenceUpdateInput } from '../../../../../../../services/events/validation'
import { updateOccurrence, type OccurrencePatch } from '../../../../../../../services/events/events'
import { requireOrganizer } from '../../../../../../../services/organizer'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const auth = await requireAuth(event)
    const id = getRouterParam(event, 'id')
    const occurrenceId = getRouterParam(event, 'occurrenceId')
    if (!id || !occurrenceId) throw apiError(404, 'NOT_FOUND')
    const db = database()
    await requireOrganizer(db, auth.user.id)
    const body = (await readBodyValidated(event, occurrenceUpdateSchema)) as OccurrenceUpdateInput
    return ok(await updateOccurrence(db, auth.user.id, id, occurrenceId, body as OccurrencePatch))
  }),
)
