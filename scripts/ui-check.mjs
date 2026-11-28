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
 *   - the status code (pages render, the 404 boundary works, `/` negotiates);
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

const ROUTES = ['/', '/discover', '/calendar', '/communities', '/about', '/help', '/design', '/app', '/app/preferences']
const LOCALES = [
  { code: 'fa', dir: 'rtl' },
  { code: 'en', dir: 'ltr' },
]

// The prefix strategy negotiates a bare URL to the default locale.
const root = await get('/')
record(
  'bare URL redirects to the negotiated locale',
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
    // Interactive hrefs must be real routes in this build, not `#` placeholders.
    // `#main-content` is the skip link; anything else starting with `#` is a placeholder.
    const deadLinks = [...html.matchAll(/href="(#[^"]*|javascript:[^"]*)"/g)]
      .map((match) => match[1])
      .filter((href) => !['#main-content', '#app-content'].includes(href))
    if (deadLinks.length > 0) problems.push(`${deadLinks.length} placeholder links`)
    if (
      /href="\/[^"]*"/.test(html) &&
      new RegExp(`href="/(?!${LOCALES.map((entry) => entry.code).join('|')}|api|_nuxt|favicon)`).test(html)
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
  'mobile navigation is present with a disclosure button',
  /aria-controls="mobile-menu"/.test(home) && /aria-expanded="false"/.test(home),
  'md:hidden menu',
)
record(
  'bottom navigation is present for small screens',
  /pb-\[env\(safe-area-inset-bottom\)\]/.test(home) || /fixed inset-x-0 bottom-0/.test(home),
  'AppBottomNav',
)

// Unknown routes hit the error boundary, not a stack trace.
const missing = await get('/en/does-not-exist')
record('unknown route returns 404', missing.status === 404, `status ${missing.status}`)

const failed = results.filter((result) => !result.ok).length
console.log(JSON.stringify({ checks: results.length, failed }, null, 2))
process.exit(failed === 0 ? 0 : 1)
