/** PATCH /api/v1/me/organizer — organizer profile edit (owner only). */
import { database, handleApi, ok, readBodyValidated, requireAuth } from '../../../../utils/http'
import { organizerProfileSchema } from '../../../../services/admin/validation'
import { updateOrganizerProfile } from '../../../../services/organizer'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const auth = await requireAuth(event)
    const body = await readBodyValidated(event, organizerProfileSchema)
    return ok({ profile: await updateOrganizerProfile(database(), auth.user.id, body) })
  }),
)
