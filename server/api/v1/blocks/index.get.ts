/** GET /api/v1/blocks — only the caller's own block list. */
import { database, handleApi, ok, requireAuth } from '../../../utils/http'
import { listBlockedUserIds } from '../../../services/social/blocks'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const auth = await requireAuth(event)
    return ok({ blockedUserIds: await listBlockedUserIds(database(), auth.user.id) })
  }),
)
