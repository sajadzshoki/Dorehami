/** POST …/occurrences/:occurrenceId/cancel — cancel one session, never the series. */
import { getRouterParam } from 'h3'
import { database, handleApi, ok, readBodyValidated, requireAuth } from '../../../../../../../../utils/http'
import { apiError } from '../../../../../../../../utils/errors'
import { cancelSchema } from '../../../../../../../../services/events/validation'
import { cancelOccurrence } from '../../../../../../../../services/events/events'
import { requireOrganizer } from '../../../../../../../../services/organizer'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const auth = await requireAuth(event)
    const id = getRouterParam(event, 'id')
    const occurrenceId = getRouterParam(event, 'occurrenceId')
    if (!id || !occurrenceId) throw apiError(404, 'NOT_FOUND')
    const db = database()
    await requireOrganizer(db, auth.user.id)
    const body = (await readBodyValidated(event, cancelSchema)) as { reason?: string | null }
    return ok(await cancelOccurrence(db, auth.user.id, id, occurrenceId, body.reason ?? null))
  }),
)
