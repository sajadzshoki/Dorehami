/**
 * Per-request context: a correlation id and the security headers every response
 * carries (SECURITY-BASELINE §1).
 *
 * `requestId` appears in the API error envelope so a support report can be
 * matched to one redacted log line. It is generated server-side and never taken
 * from the client: a client-supplied id would let a caller forge correlation.
 */
import { randomUUID } from 'node:crypto'

export default defineNitroPlugin((nitro) => {
  nitro.hooks.hook('request', (event) => {
    const requestId = randomUUID()
    event.context.requestId = requestId
    // Also made available to server-rendered pages through `useState`-free head
    // access in the API layer only; pages do not need it.
    setResponseHeader(event, 'x-request-id', requestId)
    // API responses are personal data: never cache them in a shared proxy.
    if (event.path.startsWith('/api/')) {
      setResponseHeader(event, 'cache-control', 'no-store')
      setResponseHeader(event, 'x-content-type-options', 'nosniff')
      setResponseHeader(event, 'referrer-policy', 'no-referrer')
    }
  })
})
