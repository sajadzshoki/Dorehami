/** POST /api/v1/me/organizer/events/:id/occurrences — add a manual session. */
import { getRouterParam, setResponseStatus } from 'h3'
import { database, handleApi, ok, readBodyValidated, requireAuth } from '../../../../../../../utils/http'
import { apiError } from '../../../../../../../utils/errors'
import { occurrenceCreateSchema } from '../../../../../../../services/events/validation'
import { addOccurrence } from '../../../../../../../services/events/events'
import { requireOrganizer } from '../../../../../../../services/organizer'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const auth = await requireAuth(event)
    const id = getRouterParam(event, 'id')
    if (!id) throw apiError(404, 'NOT_FOUND')
    const db = database()
    await requireOrganizer(db, auth.user.id)
    const body = (await readBodyValidated(event, occurrenceCreateSchema)) as {
      startsAt: string
      endsAt: string
      capacity?: number
    }
    setResponseStatus(event, 201)
    return ok(await addOccurrence(db, auth.user.id, id, body))
  }),
)
