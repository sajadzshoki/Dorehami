/**
 * HTTP plumbing shared by every API route.
 *
 * The point of this file is that authorization data has exactly one origin: the
 * `dorehami_session` cookie, resolved against a live session row. No route reads
 * a user id, a role or a status from the request body, the query string or a
 * header. `requireAuth()` is the only way to obtain a `userId` for a mutation,
 * which makes the rule mechanical instead of a habit.
 */
import {
  deleteCookie,
  getCookie,
  getQuery,
  getRequestHeader,
  readBody,
  setCookie,
  setResponseHeader,
  setResponseStatus,
  type H3Event,
} from 'h3'
import type { AppConfig } from './config'
import { getAppConfig } from './config'
import { getDatabaseHandle, type Database } from './db'
import { getLogger } from './logger'
import { hashIdentifier } from './crypto'
import { apiError, toApiError } from './errors'
import {
  SESSION_COOKIE,
  createSession,
  resolveSession,
  revokeSession,
  touchSession,
  sessionSecret,
  cookieOptions,
  cookieMaxAge,
} from '../services/auth/sessions'
import type { AuthenticatedRequest } from '../services/auth/types'
import type { SmsProvider } from '../services/sms/types'
import { createMockProvider, type MockSmsProvider } from '../services/sms/mock'
import { createKavenegarProvider } from '../services/sms/kavenegar'
import { getBrandServerName } from './brand'

/* ---------------------------------------------------------------- services */

let mockProvider: MockSmsProvider | undefined

/**
 * The SMS adapter for this process.
 *
 * Selection is explicit and fails closed: production without a usable real
 * provider throws, it does not fall back to the mock (T-22). The mock is only
 * reachable when `NODE_ENV !== 'production'` and it was requested by name.
 */
export function getSmsProvider(config: AppConfig = getAppConfig()): SmsProvider {
  const requested = config.smsProvider
  if (config.environment === 'production') {
    if (requested !== 'kavenegar' || !config.kavenegarApiKey) {
      // parseConfig already rejects this combination at boot; this is the second
      // layer so a runtime config swap cannot silently enable a fake sender.
      throw apiError(503, 'SERVICE_UNAVAILABLE')
    }
    return createKavenegarProvider({
      apiKey: config.kavenegarApiKey,
      sender: config.kavenegarSender ?? '',
      brandName: getBrandServerName('fa'),
    })
  }
  if (requested === 'kavenegar') {
    // A real provider was requested but cannot be constructed. Answer honestly
    // instead of silently substituting the mock: a developer must never believe
    // a message was sent because the fallback happened to succeed.
    if (!config.kavenegarApiKey) throw apiError(503, 'SERVICE_UNAVAILABLE')
    return createKavenegarProvider({
      apiKey: config.kavenegarApiKey,
      sender: config.kavenegarSender ?? '',
      brandName: getBrandServerName('fa'),
    })
  }
  // Unset or explicitly `mock` outside production: the documented dev adapter.
  mockProvider ??= createMockProvider()
  return mockProvider
}

/** Test seam: the mock provider instance, so assertions can read deliveries. */
export function getMockSmsProvider(): MockSmsProvider | undefined {
  return mockProvider
}

export function setMockSmsProvider(provider: MockSmsProvider | undefined): void {
  mockProvider = provider
}

/* ----------------------------------------------------------------- context */

export interface RequestMeta {
  ip: string
  userAgent: string
  locale: 'fa' | 'en'
}

/**
 * Client IP.
 *
 * `x-forwarded-for` is honoured because the product runs behind a reverse proxy;
 * only the first hop is used, and the value is hashed before storage, so a
 * spoofed header changes a rate-limit key but cannot forge a session or an
 * identity. `NITRO_PRESET` deployments that do not set the header fall back to
 * the socket address.
 */
export function requestMeta(event: H3Event): RequestMeta {
  // Behind a proxy, only the first hop is meaningful. Without the explicit
  // opt-in the socket address is used, because an app that is directly
  // reachable would otherwise let a caller pick its own rate-limit key.
  const forwarded = getAppConfig().trustProxyHeaders ? getRequestHeader(event, 'x-forwarded-for') : undefined
  const ip = (forwarded?.split(',')[0]?.trim() || event.node.req.socket.remoteAddress || 'unknown').slice(0, 64)
  const userAgent = (getRequestHeader(event, 'user-agent') ?? '').slice(0, 400)
  const header = getRequestHeader(event, 'x-dorehami-locale')
  const queryLocale = getQuery(event).locale
  const raw = typeof header === 'string' ? header : typeof queryLocale === 'string' ? queryLocale : ''
  return { ip, userAgent, locale: raw === 'en' ? 'en' : 'fa' }
}

export function database(): Database {
  return getDatabaseHandle(getAppConfig()).db
}

export function config(): AppConfig {
  return getAppConfig()
}

export function logger() {
  const current = getAppConfig()
  return getLogger(current)
}

/* ------------------------------------------------------------------ errors */

/** h3 types the status as its own `StatusCode` union; these are ordinary 4xx/5xx. */
const setHttpStatus = setResponseStatus as unknown as (event: H3Event, code: number) => void

/**
 * Wrap a handler: converts thrown `ApiError`s into the API envelope, maps
 * anything unrecognised to `INTERNAL`, and stamps `requestId` + `Retry-After`.
 * Unhandled errors are logged by code only — never with a request body.
 */
export async function handleApi<T>(event: H3Event, run: () => Promise<T>): Promise<T> {
  try {
    return await run()
  } catch (error) {
    const apiErrorValue = toApiError(error)
    if (apiErrorValue.code === 'INTERNAL') {
      // Name and message only, and only outside production: a driver/ORM message
      // is useful when developing and must never reach a production log.
      logger().error(
        {
          event: 'api.unhandled',
          requestId: event.context.requestId,
          errorName: (error as Error)?.name,
          ...(config().environment === 'production' ? {} : { errorMessage: (error as Error)?.message }),
        },
        'unhandled API error',
      )
    }
    if (apiErrorValue.statusCode === 429 && apiErrorValue.details?.retryAfter) {
      setResponseHeader(event, 'retry-after', apiErrorValue.details.retryAfter as number)
    }
    setHttpStatus(event, apiErrorValue.statusCode)
    return {
      error: {
        code: apiErrorValue.code,
        message: apiErrorValue.messageKey,
        details: apiErrorValue.details,
        requestId: event.context.requestId ?? null,
      },
    } as T
  }
}

/** Success envelope (API-CONTRACTS §2). */
export function ok<T>(data: T, meta?: Record<string, unknown>): { data: T; meta?: Record<string, unknown> } {
  return meta ? { data, meta } : { data }
}

/** Parse a JSON body and validate it, turning zod failures into field details. */
export async function readBodyValidated<
  Schema extends {
    safeParse: (value: unknown) => { success: boolean; data?: unknown; error?: unknown }
    _output: unknown
  },
>(event: H3Event, schema: Schema): Promise<Schema['_output']> {
  let body: unknown
  try {
    body = await readBody(event)
  } catch {
    throw apiError(400, 'VALIDATION_FAILED', { fields: { body: 'invalid_json' } })
  }
  if (body === undefined || body === null) body = {}
  const parsed = schema.safeParse(body)
  if (!parsed.success) {
    const issues = (parsed.error as { issues?: { path: (string | number)[]; message: string }[] }).issues ?? []
    const fields: Record<string, string> = {}
    for (const issue of issues) fields[issue.path.join('.') || 'body'] = issue.message
    throw apiError(400, 'VALIDATION_FAILED', { fields })
  }
  return parsed.data as Schema['_output']
}

/** Same validation contract as `readBodyValidated`, for query strings. */
export function readQueryValidated<
  Schema extends {
    safeParse: (value: unknown) => { success: boolean; data?: unknown; error?: unknown }
    _output: unknown
  },
>(event: H3Event, schema: Schema): Schema['_output'] {
  const parsed = schema.safeParse(getQuery(event))
  if (!parsed.success) {
    const issues = (parsed.error as { issues?: { path: (string | number)[]; message: string }[] }).issues ?? []
    const fields: Record<string, string> = {}
    for (const issue of issues) fields[issue.path.join('.') || 'query'] = issue.message
    throw apiError(400, 'VALIDATION_FAILED', { fields })
  }
  return parsed.data as Schema['_output']
}

/* ---------------------------------------------------------------- sessions */

/** Resolve the acting user from the session cookie, or `null`. */
export async function currentAuth(event: H3Event): Promise<AuthenticatedRequest | null> {
  const token = getCookie(event, SESSION_COOKIE)
  if (!token) return null
  const current = config()
  if (!current.sessionSecret) return null
  const db = database()
  const auth = await resolveSession(db, current, token)
  if (!auth) return null
  // Sliding idle: a session that is used stays alive, and `lastSeenAt` moves
  // with it. Failures here must not turn a valid request into a 500; the token
  // has already been verified, and the next request will try again.
  await touchSession(db, current, auth).catch(() => undefined)
  return auth
}

/** Require a live session; throws the standard 401 otherwise. */
export async function requireAuth(event: H3Event): Promise<AuthenticatedRequest> {
  const auth = await currentAuth(event)
  if (!auth) throw apiError(401, 'UNAUTHENTICATED')
  return auth
}

/**
 * Platform admin gate (ADR-0006). `is_platform_admin` is granted out of band
 * (SQL/CLI) and every use is audited by the mutation that follows; there is no
 * self-service path to it and no client-supplied role anywhere.
 */
export async function requireAdmin(event: H3Event): Promise<AuthenticatedRequest> {
  const auth = await requireAuth(event)
  if (!auth.user.isPlatformAdmin) throw apiError(403, 'FORBIDDEN')
  return auth
}

/** Issue a session for `userId` and set the cookie. Returns nothing secret. */
export async function startSession(event: H3Event, userId: string): Promise<{ sessionId: string; expiresAt: string }> {
  const current = config()
  const meta = requestMeta(event)
  // Fail before writing anything if the server cannot hash tokens.
  sessionSecret(current)
  const issued = await createSession(database(), current, { userId, ip: meta.ip, userAgent: meta.userAgent })
  setCookie(event, SESSION_COOKIE, issued.token, cookieOptions(current, cookieMaxAge(current)))
  return { sessionId: issued.sessionId, expiresAt: issued.expiresAt.toISOString() }
}

export async function endSession(event: H3Event, reason: string): Promise<void> {
  const current = config()
  const token = getCookie(event, SESSION_COOKIE)
  if (token && current.sessionSecret) {
    const auth = await resolveSession(database(), current, token)
    if (auth) await revokeSession(database(), auth.session.id, reason)
  }
  deleteCookie(event, SESSION_COOKIE, { path: '/', secure: current.environment === 'production' })
}

/** Stable, non-reversible IP fingerprint for audit rows. */
export function ipHash(meta: RequestMeta, cfg: AppConfig = config()): string | null {
  return cfg.sessionSecret ? hashIdentifier(cfg.sessionSecret, `ip:${meta.ip}`) : null
}
