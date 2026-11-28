/** POST /api/v1/communities — create a draft community; the creator is its manager. */
import { readBodyValidated, database, handleApi, ok, requireAuth } from '../../../utils/http'
import { communityCreateSchema } from '../../../services/communities/validation'
import { createCommunity, type CommunityInput } from '../../../services/communities/communities'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const auth = await requireAuth(event)
    const body = (await readBodyValidated(event, communityCreateSchema)) as CommunityInput
    setResponseStatus(event, 201)
    return ok({ community: await createCommunity(database(), auth.user.id, body) })
  }),
)
