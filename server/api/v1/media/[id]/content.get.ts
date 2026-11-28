/** GET /api/v1/media/:id/content — authorized byte proxy for private buckets. */
import { getRouterParam, setResponseHeader } from 'h3'
import { currentAuth, database, handleApi } from '../../../../utils/http'
import { apiError } from '../../../../utils/errors'
import { readMediaBytes } from '../../../../services/media/media'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const id = getRouterParam(event, 'id')
    if (!id) throw apiError(404, 'NOT_FOUND')
    const auth = await currentAuth(event)
    const media = await readMediaBytes(database(), id, auth?.user.id)
    setResponseHeader(event, 'content-type', media.mimeType)
    setResponseHeader(event, 'content-length', media.sizeBytes)
    setResponseHeader(event, 'x-content-type-options', 'nosniff')
    setResponseHeader(event, 'content-disposition', 'inline')
    setResponseHeader(event, 'cache-control', media.isPublic ? 'public, max-age=300' : 'private, no-store')
    return media.bytes
  }),
)
