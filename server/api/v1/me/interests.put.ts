/**
 * PUT /api/v1/me/interests — replace the interest set (1–10 slugs, D-15).
 */
import { currentAuth, database, handleApi, ok, readBodyValidated } from '../../../utils/http'
import { interestsUpdateSchema } from '../../../services/auth/validation'
import { setInterests } from '../../../services/auth/profile'
import { apiError } from '../../../utils/errors'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const auth = await currentAuth(event)
    if (!auth) throw apiError(401, 'UNAUTHENTICATED')
    const body = (await readBodyValidated(event, interestsUpdateSchema)) as { interests: string[] }
    return ok(await setInterests(database(), auth.user.id, body.interests))
  }),
)
