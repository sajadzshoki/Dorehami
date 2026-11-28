/** POST /api/v1/notifications/read — mark all, or the given ids, as read. */
import { database, handleApi, ok, readBodyValidated, requireAuth } from '../../../utils/http'
import { notificationReadSchema } from '../../../services/events/validation'
import { markRead } from '../../../services/notifications'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const auth = await requireAuth(event)
    const body = (await readBodyValidated(event, notificationReadSchema)) as { ids?: string[] }
    return ok({ updated: await markRead(database(), auth.user.id, body.ids) })
  }),
)
