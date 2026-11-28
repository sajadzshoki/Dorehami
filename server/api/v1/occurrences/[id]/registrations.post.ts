/**
 * POST /api/v1/occurrences/:id/registrations — register the acting user.
 *
 * Rate limited per account (not per IP: a shared network must not be able to
 * exhaust someone else's budget, and a single account must not be able to churn
 * capacity). `409 EVENT_FULL` / `409 ALREADY_REGISTERED` are the stable outcomes
 * of the concurrency race, not generic 500s.
 */
import { getRouterParam, setResponseStatus } from 'h3'
import { config, database, handleApi, requireAuth } from '../../../../utils/http'
import { apiError } from '../../../../utils/errors'
import { enforceLimit } from '../../../../services/auth/rate-limit'
import { registerForOccurrence } from '../../../../services/events/registration'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const auth = await requireAuth(event)
    const occurrenceId = getRouterParam(event, 'id')
    if (!occurrenceId) throw apiError(404, 'NOT_FOUND')
    const db = database()
    const secret = config().sessionSecret
    if (secret) {
      await enforceLimit(db, secret, {
        bucket: 'event.registration',
        key: auth.user.id,
        limit: 30,
        windowSeconds: 3600,
      })
    }
    const result = await registerForOccurrence(db, auth.user.id, occurrenceId)
    setResponseStatus(event, 201)
    return { data: result }
  }),
)
