/** POST /api/v1/reports — report visible content; never reveals report state publicly. */
import { database, handleApi, ok, readBodyValidated, requireAuth, config } from '../../../utils/http'
import { reportCreateSchema } from '../../../services/communities/validation'
import { createReport } from '../../../services/social/reports'
import { enforceLimit } from '../../../services/auth/rate-limit'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const auth = await requireAuth(event)
    const body = await readBodyValidated(event, reportCreateSchema)
    await enforceLimit(database(), config().sessionSecret as string, {
      bucket: 'report:create',
      key: auth.user.id,
      limit: 10,
      windowSeconds: 86_400,
    })
    setResponseStatus(event, 201)
    return ok(await createReport(database(), auth.user.id, body))
  }),
)
