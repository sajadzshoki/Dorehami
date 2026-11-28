/**
 * GET /api/v1/occurrences/:id/attendees — privacy-filtered attendee names.
 *
 * Organizer, or a confirmed attendee of that occurrence. Counts are public
 * elsewhere; identities are not, and a non-participant gets a 403 whose reason
 * is the documented "participants only" rule.
 */
import { getRouterParam } from 'h3'
import { database, handleApi, ok, requireAuth } from '../../../../utils/http'
import { apiError } from '../../../../utils/errors'
import { listAttendees } from '../../../../services/events/registration'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const auth = await requireAuth(event)
    const occurrenceId = getRouterParam(event, 'id')
    if (!occurrenceId) throw apiError(404, 'NOT_FOUND')
    const result = await listAttendees(database(), auth.user.id, occurrenceId)
    setResponseHeader(event, 'cache-control', 'private, no-store')
    return ok(result)
  }),
)
