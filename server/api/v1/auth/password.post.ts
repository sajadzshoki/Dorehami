/**
 * POST /api/v1/auth/password — password login (optional path, ADR-0005).
 *
 * Three properties:
 *  - rate-limited per phone and per IP independently, so neither a single
 *    address nor a rotating pool of addresses turns into an unlimited oracle;
 *  - the same answer (`401 PASSWORD_INVALID`) for an unknown phone, a phone with
 *    no password set and a wrong password, so it cannot enumerate accounts;
 *  - a suspended or deletion-pending account is refused before the hash is even
 *    compared (the status is not a secret the login page can probe cheaply —
 *    the rate limit covers that).
 */
import { getAppConfig } from '../../../utils/config'
import {
  handleApi,
  ok,
  readBodyValidated,
  requestMeta,
  database,
  startSession,
  ipHash,
  logger,
} from '../../../utils/http'
import { passwordLoginSchema } from '../../../services/auth/validation'
import { checkPassword } from '../../../services/auth/profile'
import { enforceLimit } from '../../../services/auth/rate-limit'
import { normalizePhone } from '../../../services/auth/phone'
import { apiError } from '../../../utils/errors'
import { record } from '../../../services/audit'
import { sessionSecret } from '../../../services/auth/sessions'

export default defineEventHandler(async (event) =>
  handleApi(event, async () => {
    const body = (await readBodyValidated(event, passwordLoginSchema)) as { phone: string; password: string }
    const meta = requestMeta(event)
    const config = getAppConfig()
    const secret = sessionSecret(config)
    const db = database()
    const phone = normalizePhone(body.phone)
    if (!phone) throw apiError(401, 'PASSWORD_INVALID')

    await enforceLimit(db, secret, {
      bucket: 'password:login:phone',
      key: phone,
      limit: config.otpMaxAttempts,
      windowSeconds: config.rateLimitWindowSeconds,
    })
    await enforceLimit(db, secret, {
      bucket: 'password:login:ip',
      key: meta.ip,
      limit: Math.max(config.otpMaxPerIpPerHour, 20),
      windowSeconds: config.rateLimitWindowSeconds,
    })

    const user = await checkPassword(db, phone, body.password)
    if (!user) {
      logger().info({ event: 'auth.password.failed' }, 'password login failed')
      throw apiError(401, 'PASSWORD_INVALID')
    }

    const session = await startSession(event, user.id)
    await record(db, {
      actorUserId: user.id,
      action: 'auth.login',
      targetType: 'user',
      targetId: user.id,
      metadata: { method: 'password' },
      ipHash: ipHash(meta, config),
    })
    return ok({ user, session: { expiresAt: session.expiresAt }, isNewAccount: false })
  }),
)
