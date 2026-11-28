/** POST /api/v1/media — private image upload (multipart, images only). */
import { readMultipartFormData, getRequestHeader, setResponseStatus } from 'h3'
import { config, database, handleApi, ok, requireAuth } from '../../../utils/http'
import { apiError, validationFailed } from '../../../utils/errors'
import { enforceLimit } from '../../../services/auth/rate-limit'
import { uploadMedia } from '../../../services/media/media'
import type { MediaPurpose } from '../../../../db/schema'

const PURPOSES: MediaPurpose[] = ['community_cover', 'event_cover', 'avatar', 'attachment']

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const auth = await requireAuth(event)
    const appConfig = config()
    const length = Number(getRequestHeader(event, 'content-length') ?? '0')
    if (Number.isFinite(length) && length > appConfig.mediaMaxBytes + 16_384) {
      throw apiError(413, 'PAYLOAD_TOO_LARGE', { maxBytes: appConfig.mediaMaxBytes })
    }
    await enforceLimit(database(), appConfig.sessionSecret as string, {
      bucket: 'media:upload',
      key: auth.user.id,
      limit: 20,
      windowSeconds: 3600,
    })
    const parts = await readMultipartFormData(event).catch(() => undefined)
    const file = parts?.find((part) => part.name === 'file' && part.filename)
    if (!file?.data) throw validationFailed({ file: 'required' })
    const field = (name: string) => {
      const value = parts
        ?.find((part) => part.name === name)
        ?.data?.toString('utf8')
        .trim()
      return value || undefined
    }
    const rawPurpose = field('purpose') ?? 'attachment'
    if (!PURPOSES.includes(rawPurpose as MediaPurpose)) throw validationFailed({ purpose: 'invalid' })
    const result = await uploadMedia(database(), auth.user.id, {
      bytes: file.data,
      declaredType: file.type,
      purpose: rawPurpose as MediaPurpose,
      communityId: field('communityId') ?? null,
      eventId: field('eventId') ?? null,
    })
    setResponseStatus(event, 201)
    return ok({ media: result })
  }),
)
