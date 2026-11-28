/** PATCH /api/v1/admin/settings — validated, audited setting change. */
import { database, handleApi, ok, readBodyValidated, requireAdmin } from '../../../../utils/http'
import { settingsUpdateSchema } from '../../../../services/admin/validation'
import { updateSetting } from '../../../../services/admin/settings'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const auth = await requireAdmin(event)
    const body = await readBodyValidated(event, settingsUpdateSchema)
    return ok({ setting: await updateSetting(database(), auth.user.id, body.key, body.value) })
  }),
)
