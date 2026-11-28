/**
 * Private page HTML must not be cached by a shared proxy, even when the page is
 * server-rendered. The service worker already refuses to cache these paths; this
 * is the HTTP counterpart. Private API routes set their own `no-store`.
 */
const PRIVATE_PAGE =
  /^\/(?:fa|en)\/(?:app|notifications|messages|me|admin|organizer)(?:\/|$)|\/communities\/[^/]+\/manage(?:\/|$)/

export default defineEventHandler((event) => {
  const path = getRequestURL(event).pathname
  if (!PRIVATE_PAGE.test(path)) return
  setResponseHeader(event, 'cache-control', 'private, no-store')
  setResponseHeader(event, 'x-robots-tag', 'noindex, nofollow')
})
