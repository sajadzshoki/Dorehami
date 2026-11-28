/** PUT /api/v1/me/notification-preferences — per-type push on/off. */
import { database, handleApi, ok, readBodyValidated, requireAuth } from '../../../../utils/http'
import { notificationPreferencesSchema } from '../../../../services/notification-validation'
import { updateNotificationPreferences, type NotificationType } from '../../../../services/notifications'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const auth = await requireAuth(event)
    const body = (await readBodyValidated(event, notificationPreferencesSchema)) as {
      preferences: { type: NotificationType; push: boolean }[]
    }
    return ok({
      preferences: await updateNotificationPreferences(database(), auth.user.id, body.preferences),
    })
  }),
)
