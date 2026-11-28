/** POST /api/v1/admin/content/:type/:id/moderate — platform admin moderation. */
import { getRouterParam } from 'h3'
import { database, handleApi, ok, readBodyValidated, requireAdmin } from '../../../../../../utils/http'
import { apiError } from '../../../../../../utils/errors'
import { moderationSchema } from '../../../../../../services/communities/validation'
import { moderateContent } from '../../../../../../services/communities/posts'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const auth = await requireAdmin(event)
    const type = getRouterParam(event, 'type')
    const id = getRouterParam(event, 'id')
    if ((type !== 'post' && type !== 'comment') || !id) throw apiError(404, 'NOT_FOUND')
    const body = await readBodyValidated(event, moderationSchema)
    await moderateContent(database(), auth.user.id, { type, id }, body.action, body.reason ?? null, { asAdmin: true })
    return ok({ moderated: true })
  }),
)
