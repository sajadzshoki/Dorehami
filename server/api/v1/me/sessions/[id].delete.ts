/**
 * DELETE /api/v1/me/sessions/:id — revoke one of the caller's own sessions.
 *
 * The predicate is `(id = :id AND user_id = <session user>)`, so a valid id that
 * belongs to someone else revokes nothing and answers 404 — it does not confirm
 * that the session exists.
 */
import { currentAuth, database, handleApi, ok } from '../../../../utils/http'
import { revokeOwnSession } from '../../../../services/auth/sessions'
import { apiError, notFound } from '../../../../utils/errors'
import { record } from '../../../../services/audit'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const auth = await currentAuth(event)
    if (!auth) throw apiError(401, 'UNAUTHENTICATED')
    const id = getRouterParam(event, 'id')
    if (!id || !/^[0-9a-f-]{36}$/i.test(id)) throw notFound()
    const db = database()
    const revoked = await revokeOwnSession(db, auth.user.id, id)
    if (!revoked) throw notFound()
    await record(db, {
      actorUserId: auth.user.id,
      action: 'auth.session.revoked',
      targetType: 'session',
      targetId: id,
    })
    return ok({ revoked: true })
  }),
)
