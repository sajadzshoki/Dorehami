/** POST /api/v1/posts/:id/moderate — community manager hides/removes/restores. */
import { getRouterParam } from 'h3'
import { database, handleApi, ok, readBodyValidated, requireAuth } from '../../../../utils/http'
import { apiError } from '../../../../utils/errors'
import { moderationSchema } from '../../../../services/communities/validation'
import { moderateContent } from '../../../../services/communities/posts'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const auth = await requireAuth(event)
    const id = getRouterParam(event, 'id')
    if (!id) throw apiError(404, 'NOT_FOUND')
    const body = await readBodyValidated(event, moderationSchema)
    await moderateContent(database(), auth.user.id, { type: 'post', id }, body.action, body.reason ?? null)
    return ok({ moderated: true })
  }),
)
