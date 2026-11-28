/**
 * `/robots.txt` — public pages may be indexed; authenticated workspaces may not.
 *
 * The same `noindex` intent is enforced per-response with `x-robots-tag` for
 * private pages (see `server/middleware/private-pages.ts`), so this file is a
 * crawl hint and not the only control.
 */
import { getAppConfig } from '../utils/config'

export default defineEventHandler((event) => {
  const base = (getAppConfig().appBaseUrl ?? 'https://dorehami.ir').replace(/\/+$/, '')
  setResponseHeader(event, 'content-type', 'text/plain; charset=utf-8')
  setResponseHeader(event, 'cache-control', 'public, max-age=3600')
  const lines = [
    'User-agent: *',
    'Allow: /',
    'Disallow: /api/',
    'Disallow: /admin',
    'Disallow: /fa/admin',
    'Disallow: /en/admin',
    'Disallow: /fa/app',
    'Disallow: /en/app',
    'Disallow: /fa/organizer',
    'Disallow: /en/organizer',
    'Disallow: /fa/me',
    'Disallow: /en/me',
    'Disallow: /fa/messages',
    'Disallow: /en/messages',
    'Disallow: /fa/notifications',
    'Disallow: /en/notifications',
    'Disallow: /fa/login',
    'Disallow: /en/login',
    'Disallow: /offline.html',
    '',
    `Sitemap: ${base}/sitemap.xml`,
    '',
  ]
  return lines.join('\n')
})
