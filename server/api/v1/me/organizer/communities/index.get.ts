/** GET /api/v1/me/organizer/communities — communities the user actually manages. */
import { database, handleApi, ok, requireAuth } from '../../../../../utils/http'
import { requireOrganizer } from '../../../../../services/organizer'
import { listManagedCommunities } from '../../../../../services/communities/communities'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const auth = await requireAuth(event)
    const db = database()
    await requireOrganizer(db, auth.user.id)
    setResponseHeader(event, 'cache-control', 'private, no-store')
    return ok({ items: await listManagedCommunities(db, auth.user.id) })
  }),
)
