/** POST /api/v1/me/organizer/events — create a draft event (single or series). */
import { database, handleApi, ok, readBodyValidated, requireAuth } from '../../../../../utils/http'
import { eventCreateSchema, type EventCreateInput } from '../../../../../services/events/validation'
import { createEvent } from '../../../../../services/events/events'
import { requireOrganizer } from '../../../../../services/organizer'
import type { EventInput } from '../../../../../services/events/types'

import { setResponseStatus } from 'h3'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const auth = await requireAuth(event)
    const db = database()
    // Authorization precedes body validation: a non-organizer must receive the
    // stable 403 regardless of how malformed their payload is.
    await requireOrganizer(db, auth.user.id)
    const body = (await readBodyValidated(event, eventCreateSchema)) as EventCreateInput
    const created = await createEvent(db, auth.user.id, body as EventInput)
    setResponseStatus(event, 201)
    return ok(created)
  }),
)
