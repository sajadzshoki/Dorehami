/**
 * Reject oversized API bodies before a parser allocates the whole payload.
 *
 * JSON mutations are capped at 1 MiB. The media upload route is the one
 * deliberate exception (the configured image limit plus multipart overhead) and
 * re-checks the exact payload in the service layer. A chunked request without a
 * `Content-Length` is still bounded by the route's own parser, but this closes
 * the common case cheaply.
 */
import { getMethod, getRequestHeader } from 'h3'
import { getAppConfig } from '../utils/config'

const JSON_LIMIT = 1024 * 1024

export default defineEventHandler((event) => {
  if (!event.path.startsWith('/api/')) return
  if (!['POST', 'PUT', 'PATCH'].includes(getMethod(event))) return
  const raw = getRequestHeader(event, 'content-length')
  if (!raw) return
  const length = Number(raw)
  if (!Number.isFinite(length) || length < 0) return
  const limit = event.path.startsWith('/api/v1/media') ? getAppConfig().mediaMaxBytes + 64 * 1024 : JSON_LIMIT
  if (length <= limit) return

  setResponseStatus(event, 413)
  return {
    error: {
      code: 'PAYLOAD_TOO_LARGE',
      message: 'errors.PAYLOAD_TOO_LARGE',
      details: { maxBytes: limit },
      requestId: (event.context.requestId as string | undefined) ?? null,
    },
  }
})
