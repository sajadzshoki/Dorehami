#!/usr/bin/env node
/**
 * Read-only post-deployment smoke test.
 *
 *   BASE_URL=https://events.example.com node scripts/smoke-test.mjs
 *
 * It checks public pages, health/readiness, the crawler contract and response
 * hardening. It never authenticates, mutates data or sends an OTP. A non-zero
 * exit is a failed release gate.
 */
const BASE = (process.env.BASE_URL ?? 'http://127.0.0.1:3000').replace(/\/$/, '')
const results = []
const failures = []

function check(name, ok, detail = '') {
  results.push({ name, ok, detail })
  if (!ok) failures.push(name)
}

async function request(path, options = {}) {
  const started = Date.now()
  try {
    const response = await fetch(`${BASE}${path}`, { redirect: 'manual', ...options })
    return { response, ms: Date.now() - started, body: await response.text() }
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error), ms: Date.now() - started }
  }
}

const health = await request('/api/health')
check('GET /api/health → 200', health.response?.status === 200, health.error ?? String(health.response?.status))
check('health body says ok', Boolean(health.body?.includes('"status":"ok"')))

const ready = await request('/api/ready')
check('GET /api/ready → 200', ready.response?.status === 200, ready.error ?? String(ready.response?.status))
check('readiness reports ready', Boolean(ready.body?.includes('"status":"ready"')))

const home = await request('/fa')
check('GET /fa → 200', home.response?.status === 200, home.error ?? String(home.response?.status))
check('Persian home renders', Boolean(home.body && /دورهمی|رویداد|کشف/.test(home.body)))
const csp = home.response?.headers.get('content-security-policy') ?? ''
check('CSP is present', csp.includes("default-src 'self'"))
check('inline scripts use a nonce', /script-src 'self' 'nonce-/.test(csp))
check('nosniff is present', home.response?.headers.get('x-content-type-options') === 'nosniff')
check('frame-ancestors is present', csp.includes('frame-ancestors'))

const english = await request('/en')
check('GET /en → 200', english.response?.status === 200, english.error ?? String(english.response?.status))

const events = await request('/api/v1/events?page=1&pageSize=1')
check('public events API → 200', events.response?.status === 200, events.error ?? String(events.response?.status))

const robots = await request('/robots.txt')
check('GET /robots.txt → 200', robots.response?.status === 200)
check('robots names the sitemap', Boolean(robots.body?.includes('/sitemap.xml')))

const sitemap = await request('/sitemap.xml')
check('GET /sitemap.xml → 200', sitemap.response?.status === 200)
check('sitemap is a urlset', Boolean(sitemap.body?.startsWith('<?xml') && sitemap.body.includes('<urlset')))

const unknown = await request('/en/does-not-exist-smoke')
check('unknown route is a 404', unknown.response?.status === 404, String(unknown.response?.status))

// A private page must never be shared-cacheable. Unauthenticated access may be a
// redirect or a 404 depending on the deployment; both are acceptable here.
const privatePage = await request('/fa/messages')
check(
  'private page is not shared-cacheable',
  [200, 302, 303, 307, 308, 401, 403, 404].includes(privatePage.response?.status ?? 0) &&
    (privatePage.response?.headers.get('cache-control') ?? '').includes('private'),
  `${privatePage.response?.status} ${privatePage.response?.headers.get('cache-control') ?? ''}`,
)

for (const result of results) {
  console.log(`${result.ok ? 'PASS' : 'FAIL'}  ${result.name}${result.detail ? ` — ${result.detail}` : ''}`)
}
console.log(JSON.stringify({ base: BASE, checks: results.length, failed: failures.length }, null, 2))
process.exit(failures.length === 0 ? 0 : 1)
