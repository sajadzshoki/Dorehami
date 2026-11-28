/**
 * Cross-site request protection for the JSON API (SECURITY-BASELINE §1.4).
 *
 * Session cookies are `SameSite=Lax`, which already keeps them off cross-site
 * POSTs in current browsers. This is defence in depth for older clients and for
 * a future cookie-policy change:
 *
 *  - a browser sends `Origin` on every non-GET request; if it does not match the
 *    URL this request arrived on (or `APP_BASE_URL`), the request is refused;
 *  - `Sec-Fetch-Site: cross-site` is refused even when `Origin` is absent.
 *
 * Non-browser clients (the test harness, health probes, curl) send neither
 * header and are unaffected. Requests with `Origin: null` are refused: they
 * come from sandboxed documents, not from this application.
 */
import { getMethod, getRequestHeader, getRequestURL } from 'h3'
import { getAppConfig } from '../utils/config'

const MUTATING = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])

function allowedOrigins(requestOrigin: string): Set<string> {
  const origins = new Set([requestOrigin])
  const configured = getAppConfig().appBaseUrl
  if (configured) {
    try {
      origins.add(new URL(configured).origin)
    } catch {
      // Configuration validation already rejects a malformed APP_BASE_URL.
    }
  }
  return origins
}

export default defineEventHandler((event) => {
  if (!event.path.startsWith('/api/') || !MUTATING.has(getMethod(event))) return
  const origin = getRequestHeader(event, 'origin')
  const site = getRequestHeader(event, 'sec-fetch-site')
  const requestOrigin = getRequestURL(event).origin
  const rejected =
    site === 'cross-site' || (origin !== undefined && (origin === 'null' || !allowedOrigins(requestOrigin).has(origin)))
  if (!rejected) return

  setResponseStatus(event, 403)
  return {
    error: {
      code: 'FORBIDDEN',
      message: 'errors.FORBIDDEN',
      details: null,
      requestId: (event.context.requestId as string | undefined) ?? null,
    },
  }
})
