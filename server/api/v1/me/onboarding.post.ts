/**
 * POST /api/v1/me/onboarding — one atomic completion of the first-run form.
 */
import { currentAuth, database, handleApi, ok, readBodyValidated } from '../../../utils/http'
import { onboardingSchema } from '../../../services/auth/validation'
import { completeOnboarding } from '../../../services/auth/profile'
import { apiError } from '../../../utils/errors'
import { record } from '../../../services/audit'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const auth = await currentAuth(event)
    if (!auth) throw apiError(401, 'UNAUTHENTICATED')
    const body = (await readBodyValidated(event, onboardingSchema)) as {
      displayName: string
      bio?: string | null
      city?: string | null
      locale?: 'fa' | 'en'
      interests: string[]
    }
    const user = await completeOnboarding(database(), auth.user.id, body)
    await record(database(), {
      actorUserId: auth.user.id,
      action: 'user.onboarded',
      targetType: 'user',
      targetId: auth.user.id,
      metadata: { interests: body.interests.length, city: body.city ?? null },
    })
    return ok(user)
  }),
)
