/** DELETE /api/v1/media/:id — uploader removes their own asset. */
import { getRouterParam } from 'h3'
import { database, handleApi, ok, requireAuth } from '../../../utils/http'
import { apiError } from '../../../utils/errors'
import { deleteMedia } from '../../../services/media/media'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const auth = await requireAuth(event)
    const id = getRouterParam(event, 'id')
    if (!id) throw apiError(404, 'NOT_FOUND')
    await deleteMedia(database(), auth.user.id, id)
    return ok({ deleted: true })
  }),
)
