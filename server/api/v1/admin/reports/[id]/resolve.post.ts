/** POST /api/v1/admin/reports/:id/resolve — admin triage decision. */
import { getRouterParam } from 'h3'
import { database, handleApi, ok, readBodyValidated, requireAdmin } from '../../../../../utils/http'
import { apiError } from '../../../../../utils/errors'
import { reportResolveSchema } from '../../../../../services/communities/validation'
import { resolveReport } from '../../../../../services/social/reports'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const auth = await requireAdmin(event)
    const id = getRouterParam(event, 'id')
    if (!id) throw apiError(404, 'NOT_FOUND')
    const body = await readBodyValidated(event, reportResolveSchema)
    return ok({ report: await resolveReport(database(), auth.user.id, id, body.status, body.note ?? null) })
  }),
)
