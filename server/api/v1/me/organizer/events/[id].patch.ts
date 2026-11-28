/** PATCH /api/v1/me/organizer/events/:id — content edits; material changes notify registrants. */
import { getRouterParam } from 'h3'
import { database, handleApi, ok, readBodyValidated, requireAuth } from '../../../../../utils/http'
import { apiError } from '../../../../../utils/errors'
import { eventUpdateSchema, type EventUpdateInput } from '../../../../../services/events/validation'
import { getOrganizerEvent, updateEvent, type EventContentPatch } from '../../../../../services/events/events'
import { requireOrganizer } from '../../../../../services/organizer'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const auth = await requireAuth(event)
    const id = getRouterParam(event, 'id')
    if (!id) throw apiError(404, 'NOT_FOUND')
    const db = database()
    await requireOrganizer(db, auth.user.id)
    // Ownership is checked before parsing the body so a stranger cannot probe
    // the schema of an event they do not own.
    await getOrganizerEvent(db, auth.user.id, id)
    const body = (await readBodyValidated(event, eventUpdateSchema)) as EventUpdateInput
    return ok(await updateEvent(db, auth.user.id, id, body as EventContentPatch))
  }),
)
