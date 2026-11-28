/** GET /api/v1/media/:id — authorization-checked short-lived signed URL. */
import { getRouterParam, setResponseHeader } from 'h3'
import { currentAuth, database, handleApi, ok } from '../../../utils/http'
import { apiError } from '../../../utils/errors'
import { mediaSignedView } from '../../../services/media/media'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const id = getRouterParam(event, 'id')
    if (!id) throw apiError(404, 'NOT_FOUND')
    const auth = await currentAuth(event)
    setResponseHeader(event, 'cache-control', 'private, no-store')
    return ok({ media: await mediaSignedView(database(), id, auth?.user.id) })
  }),
)
