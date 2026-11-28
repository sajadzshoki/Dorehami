/**
 * PATCH /api/v1/me/profile — display name, bio, city, locale preference.
 *
 * Every field is optional; unknown fields are rejected by the strict schema, so
 * `{ userId: '…' }` is a 400 and never a silent no-op.
 */
import { currentAuth, database, handleApi, ok, readBodyValidated } from '../../../utils/http'
import { profileUpdateSchema } from '../../../services/auth/validation'
import { getSelf, updateProfile, type ProfileUpdate } from '../../../services/auth/profile'
import { apiError } from '../../../utils/errors'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const auth = await currentAuth(event)
    if (!auth) throw apiError(401, 'UNAUTHENTICATED')
    const body = (await readBodyValidated(event, profileUpdateSchema)) as ProfileUpdate
    const db = database()
    if (Object.keys(body).length === 0) return ok(await getSelf(db, auth.user.id))
    return ok(await updateProfile(db, auth.user.id, body))
  }),
)
