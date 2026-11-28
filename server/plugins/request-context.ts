/**
 * Per-request context: a correlation id and the security headers every response
 * carries (SECURITY-BASELINE §1).
 *
 * `requestId` appears in the API error envelope so a support report can be
 * matched to one redacted log line. It is generated server-side and never taken
 * from the client: a client-supplied id would let a caller forge correlation.
 */
import { randomBytes, randomUUID } from 'node:crypto'
import { getAppConfig } from '../utils/config'
import { securityHeaders } from '../utils/security-headers'

export default defineNitroPlugin((nitro) => {
  nitro.hooks.hook('request', (event) => {
    const requestId = randomUUID()
    event.context.requestId = requestId
    setResponseHeader(event, 'x-request-id', requestId)

    // Nuxt emits inline bootstrap scripts (import map, colour mode, payload).
    // A nonce lets a strict `script-src 'self'` policy keep working without
    // `unsafe-inline`; `render:html` attaches it to every script element below.
    const nonce = randomBytes(16).toString('base64')
    event.context.cspNonce = nonce
    for (const [name, value] of Object.entries(securityHeaders({ environment: getAppConfig().environment, nonce }))) {
      setResponseHeader(event, name, value)
    }

    // API responses are personal data: never cache them in a shared proxy.
    // The media byte proxy sets the one deliberate exception (public covers) on
    // its own response, after this hook has run.
    if (event.path.startsWith('/api/')) {
      if (!event.path.startsWith('/api/v1/media/')) {
        setResponseHeader(event, 'cache-control', 'no-store')
      }
      setResponseHeader(event, 'referrer-policy', 'no-referrer')
    }
  })

  nitro.hooks.hook('render:html', (html, { event }) => {
    const nonce = event.context.cspNonce as string | undefined
    if (!nonce) return
    const attribute = ` nonce="${nonce}"`
    for (const part of ['head', 'bodyPrepend', 'bodyAppend', 'body'] as const) {
      const chunks = html[part]
      if (!Array.isArray(chunks)) continue
      html[part] = chunks.map((chunk) =>
        // Only opening tags at a markup boundary: a payload string such as
        // `"<script>"` is not a tag and must stay byte-identical.
        chunk.replace(/(^|[>\n])([ \t]*)<script(?=[\s>])(?![^>]*\bnonce=)/gi, `$1$2<script${attribute}`),
      )
    }
  })
})
