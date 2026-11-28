/**
 * PATCH /api/v1/me/privacy — profile and attendee-list visibility.
 */
import { currentAuth, database, handleApi, ok, readBodyValidated } from '../../../utils/http'
import { privacyUpdateSchema } from '../../../services/auth/validation'
import { getSelf, updatePrivacy } from '../../../services/auth/profile'
import { apiError } from '../../../utils/errors'

type Privacy = {
  profileVisibility?: 'public' | 'participants-only' | 'hidden'
  attendeeListVisibility?: 'public' | 'participants-only' | 'hidden'
}

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const auth = await currentAuth(event)
    if (!auth) throw apiError(401, 'UNAUTHENTICATED')
    const body = (await readBodyValidated(event, privacyUpdateSchema)) as Privacy
    const db = database()
    return ok(
      Object.keys(body).length === 0 ? await getSelf(db, auth.user.id) : await updatePrivacy(db, auth.user.id, body),
    )
  }),
)
