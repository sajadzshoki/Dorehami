/** POST /api/v1/blocks — block a user; idempotent and invisible to them. */
import { database, handleApi, ok, readBodyValidated, requireAuth } from '../../../utils/http'
import { blockSchema } from '../../../services/communities/validation'
import { blockUser } from '../../../services/social/blocks'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const auth = await requireAuth(event)
    const body = await readBodyValidated(event, blockSchema)
    await blockUser(database(), auth.user.id, body.userId)
    return ok({ blocked: true })
  }),
)
