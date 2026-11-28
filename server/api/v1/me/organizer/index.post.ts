/**
 * POST /api/v1/me/organizer — activate the organizer capability.
 *
 * Idempotent: calling twice returns the existing profile. Trust is decided
 * server-side (verified phone ⇒ `established`), never by the request.
 */
import { database, handleApi, ok, readBodyValidated, requireAuth } from '../../../../utils/http'
import { organizerActivationSchema } from '../../../../services/events/validation'
import { activateOrganizer } from '../../../../services/organizer'

import { setResponseStatus } from 'h3'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const auth = await requireAuth(event)
    const body = (await readBodyValidated(event, organizerActivationSchema)) as {
      displayName?: string
      bio?: string | null
      slug?: string
    }
    const profile = await activateOrganizer(database(), auth.user.id, body)
    setResponseStatus(event, 201)
    return ok({ profile })
  }),
)
