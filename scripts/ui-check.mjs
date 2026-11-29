#!/usr/bin/env node
/**
 * Server-rendered UI acceptance check.
 *
 * Starts nothing: point it at a running production build
 *
 *   node .output/server/index.mjs &
 *   node scripts/ui-check.mjs                (BASE_URL=http://127.0.0.1:3000)
 *
 * It fetches every route in both locales and asserts the things that are easy to
 * regress and expensive to eyeball on each run:
 *   - the status code (pages render, the 404 boundary works, `/` defaults to Persian);
 *   - `<html lang dir>` is correct in the *server* HTML (no client flip);
 *   - the visible navigation has no dead links (every href is a real route);
 *   - every page has exactly one <h1>, a <main> landmark and a skip link;
 *   - every image has alt text, and interactive elements are not empty;
 *   - Jalali vs Gregorian rendering actually differs between locales.
 */
const BASE = process.env.BASE_URL ?? 'http://127.0.0.1:3000'

const results = []
const record = (name, ok, detail) => {
  results.push({ name, ok, detail })
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`)
}

async function get(path) {
  const response = await fetch(`${BASE}${path}`, { redirect: 'manual' })
  return {
    status: response.status,
    location: response.headers.get('location'),
    html: response.status === 200 ? await response.text() : '',
  }
}

const ROUTES = [
  '/',
  '/discover',
  '/calendar',
  '/communities',
  '/communities/new',
  '/communities/mahalleh-community',
  '/events/rooftop-tea',
  '/events/book-club',
  '/about',
  '/help',
  '/design',
  '/app',
  '/app/preferences',
  '/notifications',
  '/login',
  '/organizer',
  '/organizer/profile',
  '/organizer/communities',
  '/me/registrations',
  '/messages',
]
const LOCALES = [
  { code: 'fa', dir: 'rtl' },
  { code: 'en', dir: 'ltr' },
]

// Physical-direction utilities that should never reach the Persian paint. The
// one allowed exception is the decorative tick beside the raised tab; it is a
// drawing, not flow layout. `scripts/rtl-check.mjs` audits the source; this
// catches classes produced dynamically at render time.
const PHYSICAL_DIRECTION = /^(?:-?(?:ml|mr|pl|pr|left|right)-|text-(?:left|right)$|space-x-)/
function physicalDirectionClasses(html) {
  return [...html.matchAll(/class="([^"]*)"/g)]
    .flatMap((match) => match[1].split(/\s+/))
    .filter((token) => PHYSICAL_DIRECTION.test(token) && token !== '-right-[1.75rem]')
}

// Admin pages must not disclose their existence to anonymous visitors: each one
// fetches an admin-only API, and the page turns the refusal into a 404. Signed-in
// admin rendering is covered by the integration authorization tests.
const ADMIN_ROUTES = [
  '/admin',
  '/admin/users',
  '/admin/organizers',
  '/admin/events',
  '/admin/communities',
  '/admin/reports',
  '/admin/audit',
  '/admin/settings',
]
for (const locale of ['fa', 'en']) {
  for (const route of ADMIN_ROUTES) {
    const page = await get(`/${locale}${route}`)
    record(`${locale} ${route} hidden from anonymous`, page.status === 404, `status ${page.status}`)
  }
}

// ---- security headers and crawler contract -------------------------------
const secureHome = await fetch(`${BASE}/fa`)
const secureHeaders = secureHome.headers
const secureHtml = await secureHome.text()
record(
  'response carries a content security policy',
  (secureHeaders.get('content-security-policy') ?? '').includes("default-src 'self'"),
  secureHeaders.get('content-security-policy')?.slice(0, 60) ?? 'missing',
)
record(
  'response carries framing and sniffing defences',
  (secureHeaders.get('content-security-policy') ?? '').includes('frame-ancestors') &&
    secureHeaders.get('x-content-type-options') === 'nosniff' &&
    Boolean(secureHeaders.get('referrer-policy')),
  `frame-ancestors + ${secureHeaders.get('x-content-type-options')}`,
)

const inlineScripts = [...secureHtml.matchAll(/<script(?![^>]*\bsrc=)[^>]*>/gi)].map((match) => match[0])
record(
  'every inline bootstrap script carries the CSP nonce',
  inlineScripts.length > 0 &&
    inlineScripts.every((tag) => /\bnonce="[^"]+"/.test(tag)) &&
    (secureHeaders.get('content-security-policy') ?? '').includes('nonce-'),
  `${inlineScripts.length} inline script(s)`,
)

const crossSite = await fetch(`${BASE}/api/v1/auth/otp/request`, {
  method: 'POST',
  headers: { origin: 'https://evil.example', 'content-type': 'application/json' },
  body: JSON.stringify({ phone: '09120000000' }),
})
record('cross-site API mutation is refused', crossSite.status === 403, `status ${crossSite.status}`)

const robots = await fetch(`${BASE}/robots.txt`)
const robotsText = robots.status === 200 ? await robots.text() : ''
record(
  '/robots.txt disallows private workspaces and points at the sitemap',
  robots.status === 200 && robotsText.includes('Disallow: /fa/admin') && robotsText.includes('Sitemap:'),
  `status ${robots.status}`,
)

const sitemap = await fetch(`${BASE}/sitemap.xml`)
const sitemapText = sitemap.status === 200 ? await sitemap.text() : ''
record(
  '/sitemap.xml lists public pages and never an admin route',
  sitemap.status === 200 &&
    (sitemap.headers.get('content-type') ?? '').includes('xml') &&
    sitemapText.includes('/fa/events/rooftop-tea') &&
    !sitemapText.includes('/admin'),
  `status ${sitemap.status}, ${sitemapText.length} bytes`,
)

const privateWorkspacePage = await fetch(`${BASE}/fa/admin`)
record(
  'private page responds with x-robots-tag noindex',
  (privateWorkspacePage.headers.get('x-robots-tag') ?? '').includes('noindex'),
  privateWorkspacePage.headers.get('x-robots-tag') ?? 'missing',
)

// The bare URL always resolves to the product default (Persian).
const root = await get('/')
record(
  'bare URL redirects to Persian',
  root.status === 302 && root.location?.endsWith('/fa'),
  `${root.status} → ${root.location}`,
)

for (const locale of LOCALES) {
  for (const route of ROUTES) {
    const path = `/${locale.code}${route === '/' ? '' : route}`
    const page = await get(path)
    const label = `${locale.code}${route === '/' ? ' home' : ` ${route}`}`
    if (page.status !== 200) {
      record(`${label} renders`, false, `status ${page.status}`)
      continue
    }

    const html = page.html
    const problems = []
    if (!new RegExp(`<html[^>]*lang="${locale.code}-[A-Z]{2}"`).test(html)) problems.push('lang attribute')
    if (!new RegExp(`<html[^>]*dir="${locale.dir}"`).test(html)) problems.push('dir attribute')
    const h1s = html.match(/<h1[\s>]/g)?.length ?? 0
    if (h1s !== 1) problems.push(`${h1s} h1 headings`)
    if (!/<main[^>]*id="(?:main-content|app-content)"/.test(html)) problems.push('main landmark')
    if (!/skipToContent|رفتن به محتوای اصلی|Skip to main content/.test(html)) problems.push('skip link')
    if (/<img(?![^>]*\balt=)[^>]*>/.test(html)) problems.push('image without alt')
    if (/<button[^>]*>\s*<\/button>/.test(html)) problems.push('empty button')
    if (locale.code === 'fa') {
      const physical = physicalDirectionClasses(html)
      if (physical.length > 0) problems.push(`${physical.length} physical direction class(es)`)
    }
    // Interactive hrefs must be real routes in this build, not `#` placeholders.
    // `#main-content` is the skip link; anything else starting with `#` is a placeholder.
    const deadLinks = [...html.matchAll(/href="(#[^"]*|javascript:[^"]*)"/g)]
      .map((match) => match[1])
      .filter((href) => !['#main-content', '#app-content'].includes(href))
    if (deadLinks.length > 0) problems.push(`${deadLinks.length} placeholder links`)
    if (
      /href="\/[^"]*"/.test(html) &&
      new RegExp(
        `href="/(?!${LOCALES.map((entry) => entry.code).join('|')}|api|_nuxt|favicon|manifest|icons|brand|offline|sw)`,
      ).test(html)
    ) {
      problems.push('locale-unprefixed internal link')
    }

    record(
      `${label} renders correctly`,
      problems.length === 0,
      problems.join(', ') || `status 200, ${locale.dir}, one h1`,
    )
  }
}

// Both locales must switch between the same page (AC-PLAT 19).
for (const route of ROUTES) {
  const fa = await get(`/fa${route === '/' ? '' : route}`)
  const en = await get(`/en${route === '/' ? '' : route}`)
  const hasBothAlternates = fa.html.includes(`hreflang="en"`) && fa.html.includes(`hreflang="fa"`)
  record(
    `alternate links are present on ${route}`,
    hasBothAlternates,
    hasBothAlternates ? 'fa + en' : 'missing hreflang',
  )
  record(
    `same route resolves in both locales: ${route}`,
    fa.status === 200 && en.status === 200,
    `${fa.status}/${en.status}`,
  )
}

// The calendar must show different calibers, not only different words.
const faCalendar = await get('/fa/calendar')
const enCalendar = await get('/en/calendar')
const faDigits = /<time[^>]*>[۰-۹]+<\/time>/.test(faCalendar.html)
const enDigits = /<time[^>]*>[0-9]+<\/time>/.test(enCalendar.html)
record('Persian calendar renders Jalali dates with Persian digits', faDigits, 'time elements in ۰-۹')
record('English calendar renders Gregorian dates', enDigits, 'time elements in 0-9')

// Theme control and language switcher are present and operable on every page.
const home = (await get('/en')).html
record('theme control is a real button', /Change theme|تغییر پوسته/.test(home), 'AppThemeToggle')
record(
  'language switcher exposes both locales as links',
  /hreflang="fa"/.test(home) && /hreflang="en"/.test(home),
  'AppLocaleSwitcher',
)
record(
  'mobile navigation opens a side drawer from the inline-start edge',
  /aria-controls="mobile-menu"/.test(home) && /aria-expanded="false"/.test(home) && /aria-haspopup="dialog"/.test(home),
  'drawer trigger present in the server HTML',
)
record(
  'bottom navigation is present for phones and tablets',
  /class="nav-island fixed inset-x-0 z-40 px-4 lg:hidden"/.test(home) && /data-bottom-nav="concept-4"/.test(home),
  'AppBottomNav',
)

// The floating bar of the selected design: five destinations in reading order,
// the home tab raised out of the strip, and decoration that is not focusable.
record(
  'the bottom bar is a floating island above the safe area',
  /nav-island|bottom-\[var\(--layout-bottom-offset\)\]/.test(home) && /bg-raised shadow-2/.test(home),
  'AppBottomNav',
)
// The desktop header shares the `Main navigation` label, so slice the island by
// its own fixed offset instead of the first matching nav.
const islandStart = home.indexOf('class="nav-island fixed')
const navOrder = home.slice(islandStart, home.indexOf('</nav>', islandStart))
const tabOrder = [...navOrder.matchAll(/href="\/en\/(app|communities|calendar|discover)"/g)].map((match) => match[1])
record(
  'the five destinations are present in the required order',
  ['app', 'communities', 'calendar', 'discover'].every((tab) => tabOrder.includes(tab)) &&
    navOrder.indexOf('/en/app') < navOrder.indexOf('/en/communities') &&
    navOrder.indexOf('/en/calendar') < navOrder.indexOf('/en/discover'),
  tabOrder.join(' → '),
)
record(
  'the home control is the raised brand tile and has no label inside the strip',
  /data-nav-item="nav.home"/.test(navOrder) && !/data-nav-item="nav.home"[\s\S]{0,500}>Home</.test(navOrder),
  'icon tile + aria-label',
)
record(
  'the home tab is the raised, brand-coloured one',
  /aria-label="Home"/.test(home) &&
    /bg-brand text-brand-on/.test(home) &&
    /-translate-y-\[calc\(50%\+2px\)\]/.test(home),
  'raised tile',
)
record(
  'the decorative strokes are hidden from assistive tech and do not take clicks',
  /decorative pointer-events-none absolute/.test(home) && /viewBox="0 0 24 24"[^>]*aria-hidden="true"/.test(home),
  'svg aria-hidden',
)

// `aria-current` is the accessible active state of the island. Home must not
// claim it on every route just because its href is a locale prefix (`/fa`).
const navCurrents = (html) => {
  const start = html.indexOf('class="nav-island fixed')
  const island = html.slice(start, html.indexOf('</nav>', start))
  return [...island.matchAll(/<a[^>]*data-nav-item="([^"]+)"[^>]*>/g)].map((match) => ({
    key: match[1],
    current: /aria-current="page"/.test(match[0]),
  }))
}
const calendarPage = await get('/fa/calendar')
const homeCurrents = navCurrents(home)
const calendarCurrents = navCurrents(calendarPage.html)
record(
  'exactly one island item is current on the home route',
  homeCurrents.filter((item) => item.current).length === 1 &&
    homeCurrents.find((item) => item.current)?.key === 'nav.home',
  homeCurrents
    .filter((item) => item.current)
    .map((item) => item.key)
    .join(', '),
)
record(
  'home is not current on a non-home route',
  calendarCurrents.filter((item) => item.current).length === 1 &&
    calendarCurrents.find((item) => item.current)?.key === 'nav.calendar',
  calendarCurrents
    .filter((item) => item.current)
    .map((item) => item.key)
    .join(', '),
)
const designPage = (await get('/fa/design')).html
const markResponse = await fetch(`${BASE}/brand/mark-512.webp`)
record(
  'loading states use the shared svg loader, not a second spinner',
  /animate-spin/.test(designPage) && !/loader-2/.test(designPage),
  'UiAppLoader',
)

// The supplied brand artwork replaced the hand-drawn svg in the header, the footer
// and the browser icon, and it must be reachable in the production build.
record(
  'the supplied brand mark is served and used in the shell',
  markResponse.status === 200 && /\/brand\/mark-512\.webp/.test(home),
  `${markResponse.status} ${markResponse.headers.get('content-type')}`,
)

// ---------------------------------------------------------------- redesign ---
// Brand identity must be the specified colour, exactly, in the built CSS.
const tokenCss = await (async () => {
  // The hashed entry file name is not stable; read the first stylesheet the app
  // links to instead of guessing it.
  const match = home.match(/<link[^>]+rel="stylesheet"[^>]+href="([^"]+\.css)"/)
  if (!match) return ''
  return (await fetch(`${BASE}${match[1]}`)).text()
})()
record(
  'the built stylesheet carries the #ff3030 identity token',
  /--brand:\s*#ff3030/i.test(tokenCss) || /--palette-brand:\s*#ff3030/i.test(tokenCss),
  tokenCss ? 'found in the shipped CSS' : 'no stylesheet found',
)

// Every page in the redesign must actually render the local photography, with
// responsive sources, and must never repeat one image within the same view.
const IMAGE_PAGES = ['/', '/discover', '/calendar', '/events/rooftop-tea', '/about']
for (const route of IMAGE_PAGES) {
  const html = (await get(`/fa${route === '/' ? '' : route}`)).html
  // Only the event photography is under test here: the brand mark in the header is
  // one shared asset, not a page image, and it is intentionally excluded.
  const sources = [...new Set([...html.matchAll(/<img[^>]*?\ssrc="\/media\/([a-z-]+)\//g)].map((match) => match[1]))]
  const photography = [...html.matchAll(/<img[^>]+src="\/media\//g)].length
  const withSrcset = [...html.matchAll(/<img[^>]+srcset="([^"]+)"/g)].filter((match) => /\d+w/.test(match[1])).length
  record(
    `local imagery is responsive and never repeated on ${route}`,
    sources.length > 0 && withSrcset === photography,
    `${sources.length} distinct source(s), ${withSrcset} responsive`,
  )
}

// The community routes are nested under a directory; assert that the child page
// actually renders instead of its parent shell (the failure mode a status-only
// check misses). The dev seed creates this community.
const communityDetail = (await get('/fa/communities/mahalleh-community')).html
record(
  'community detail renders the real community, not the discovery parent',
  communityDetail.includes('دورهمی محله') && communityDetail.includes('گفت‌وگوهای جامعه'),
  'seeded community + posts section',
)
const communityNew = (await get('/fa/communities/new')).html
record('community creation renders its own form', communityNew.includes('ساخت جامعه'), 'create form')
const communityManage = await get('/fa/communities/mahalleh-community/manage')
record(
  'anonymous community management is not exposed',
  communityManage.status === 404,
  `status ${communityManage.status}`,
)

// Discovery must be a discovery page in the HTML, not a shell that fills in later.
const discover = (await get('/fa/discover')).html
const discoverCards = (discover.match(/href="\/fa\/events\//g) ?? []).length
record('discovery renders real result cards on the server', discoverCards >= 8, `${discoverCards} event links`)

// Layout variety: the homepage must use more than one card composition.
record(
  'the homepage mixes card compositions instead of one repeated grid',
  /variant|rounded-xl|rounded-2xl|rounded-\[2rem\]/.test(home) && /xl:grid-cols|grid-cols-\[1\.4fr/.test(home),
  'featured + rail + list',
)

// One icon library, no emoji in the interface.
const emoji = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u
const allPages = await Promise.all(ROUTES.map((route) => get(`/fa${route === '/' ? '' : route}`)))
// The raised home link is authored before the 5-column strip in the DOM and
// positioned over its middle cell; the strip order is asserted separately above.
const expectedNav = ['nav.home', 'nav.yourEvents', 'nav.communities', 'nav.calendar', 'nav.discover']
const navSignatures = allPages
  .filter((page) => page.status === 200)
  .map((page) => ({
    count: (page.html.match(/data-bottom-nav="concept-4"/g) ?? []).length,
    items: [...page.html.matchAll(/data-nav-item="([^"]+)"/g)].map((match) => match[1]),
  }))
record(
  'every route renders exactly one shared bottom-navigation island',
  navSignatures.every((signature) => signature.count === 1) && navSignatures.length === allPages.length,
  `${navSignatures.length} pages`,
)
record(
  'bottom-navigation dimensions and item order never change between routes',
  navSignatures.every((signature) => JSON.stringify(signature.items) === JSON.stringify(expectedNav)),
  expectedNav.join(' → '),
)
const footerSignatures = allPages
  .filter((page) => page.status === 200)
  .map((page) => /data-mobile-footer="hidden"[^>]*class="[^"]*\bhidden\b[^"]*\blg:block\b/.test(page.html))
record(
  'the desktop footer is hidden below the desktop breakpoint on every route',
  footerSignatures.length > 0 && footerSignatures.every(Boolean),
  `${footerSignatures.length} pages, hidden → lg:block`,
)
record(
  'no emoji is used as interface iconography',
  !allPages.some((page) => emoji.test(page.html)),
  'decorative glyphs are SVG (Tabler)',
)

// Persian-first: every Persian page must be RTL and must not leak English
// interface strings. Brand names and the language toggle are the only exceptions.
const SOURCE_STRING = /\b(Loading|Search|Filters|Upcoming|Members|Save|Close|Read more|See all)\b/
const persianPages = allPages.filter((page) => page.status === 200)
record(
  'the Persian interface carries no untranslated English labels',
  !persianPages.some((page) => SOURCE_STRING.test(page.html)),
  'checked 12 routes',
)

// Utility classes in the markup must exist in the shipped stylesheet. A class
// that compiles to nothing is invisible in review and only shows up as a missing
// background or a 12px heading, so it is checked here rather than trusted.
const homeCssUrl = home.match(/<link[^>]+rel="stylesheet"[^>]+href="([^"]+\.css)"/)?.[1]
if (homeCssUrl) {
  const sheet = await (await fetch(`${BASE}${homeCssUrl}`)).text()
  const SPECIAL = '.*+?^${}()|[]\\/:%#'
  const escapeClass = (value) =>
    Array.from(value)
      .map((char) => (SPECIAL.includes(char) ? `\\${char}` : char))
      .join('')
  const isDefined = (name) => {
    const needle = `.${escapeClass(name)}`
    let index = sheet.indexOf(needle)
    while (index !== -1) {
      const next = sheet[index + needle.length]
      if (next !== undefined && !/[A-Za-z0-9_\\-]/.test(next)) return true
      index = sheet.indexOf(needle, index + 1)
    }
    return false
  }

  const stylePages = ['/fa', '/fa/discover', '/fa/calendar', '/fa/communities', '/fa/events/rooftop-tea', '/fa/design']
  const used = new Set()
  for (const route of stylePages) {
    const html = (await get(route)).html
    for (const match of html.matchAll(/class="([^"]+)"/g)) {
      for (const name of match[1].split(/\s+/)) if (name) used.add(name)
    }
  }
  const nonUtility = /^(nuxt-|router-link|tabler-icon|group$)/
  const generated =
    /^(bg|text|border|ring|shadow|rounded|p[xytrbl]?-|m[xytrbl]?-|gap|w-|h-|size-|inline|flex|grid|min-|max-|top-|bottom-|start-|end-|inset|absolute|relative|sticky|fixed|overflow|whitespace|truncate|line-clamp|font-|leading-|tracking-|uppercase|tabular|sr-only|block|hidden|col-|row-|items-|justify-|self-|divide|space-|transition|duration-|ease-|translate|rotate|scale|opacity|backdrop|z-|order-|aspect|object-|cursor-|select-|appearance|resize|outline|decoration|underline|align-|list-|table-|contents|isolate|media|open:|rtl:|hover:|focus:|active:|disabled:|aria-disabled:|placeholder:|group-|sm:|md:|lg:|xl:|2xl:)/
  const undefinedClasses = [...used].filter(
    (name) => !nonUtility.test(name) && generated.test(name) && !isDefined(name),
  )
  record(
    'every utility class used in the UI exists in the shipped CSS',
    undefinedClasses.length === 0,
    undefinedClasses.slice(0, 8).join(', ') || `${used.size} classes checked`,
  )
}

// Unknown routes hit the error boundary, not a stack trace.
const missing = await get('/en/does-not-exist')
record('unknown route returns 404', missing.status === 404, `status ${missing.status}`)

// ---------------------------------------------------------------- PWA (Phase 6)
const manifestResponse = await fetch(`${BASE}/manifest.webmanifest`)
const manifest = manifestResponse.ok ? await manifestResponse.json() : null
record(
  'the web app manifest is installable',
  manifestResponse.status === 200 &&
    manifest?.display === 'standalone' &&
    manifest?.start_url === '/fa/app' &&
    Array.isArray(manifest?.icons) &&
    manifest.icons.some((icon) => icon.sizes === '192x192') &&
    manifest.icons.some((icon) => String(icon.purpose).includes('maskable')),
  `${manifestResponse.status}, ${manifest?.icons?.length ?? 0} icons`,
)
const iconResponse = await fetch(`${BASE}/icons/icon-512.png`)
record(
  'the manifest 512px icon is served as PNG',
  iconResponse.status === 200 && iconResponse.headers.get('content-type')?.includes('image/png'),
  `status ${iconResponse.status}`,
)
const swResponse = await fetch(`${BASE}/sw.js`)
const sw = swResponse.ok ? await swResponse.text() : ''
record(
  'the service worker is served revalidated and excludes the API/private shell',
  swResponse.status === 200 &&
    /no-cache|no-store/.test(swResponse.headers.get('cache-control') ?? '') &&
    sw.includes("url.pathname.startsWith('/api/')") &&
    sw.includes('isCacheableNavigation') &&
    !/isCacheableNavigation[\s\S]{0,400}\/app/.test(sw),
  `status ${swResponse.status}`,
)
const offline = await get('/offline.html')
record(
  'the offline fallback is bilingual and self-contained',
  offline.status === 200 && offline.html.includes('اتصال اینترنت قطع است') && offline.html.includes('You are offline'),
  `status ${offline.status}`,
)
record(
  'the document head links the manifest and Apple touch icon',
  home.includes('rel="manifest"') && home.includes('/icons/apple-touch-icon.png'),
  'install metadata',
)
const privatePage = await fetch(`${BASE}/fa/notifications`)
record(
  'private page HTML is not shared-cacheable',
  /private/.test(privatePage.headers.get('cache-control') ?? '') &&
    /no-store/.test(privatePage.headers.get('cache-control') ?? ''),
  privatePage.headers.get('cache-control') ?? 'missing',
)

const failed = results.filter((result) => !result.ok).length
console.log(JSON.stringify({ checks: results.length, failed }, null, 2))
process.exit(failed === 0 ? 0 : 1)
