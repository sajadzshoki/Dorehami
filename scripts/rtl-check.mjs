#!/usr/bin/env node
/**
 * RTL regression check.
 *
 * Run with `node scripts/rtl-check.mjs` (or `pnpm rtl:check`).
 *
 * The app is built for two directions, but Tailwind's physical utilities are
 * always one keystroke away. This check reads every Vue component and fails when
 * a physical-direction class slips in without a logical or RTL counterpart:
 *
 *   - margin/padding/inset (`ml-*`, `pr-*`, `left-*`, `right-*`, …)
 *   - physical text alignment, borders, radii, gradients, floats and spacing
 *   - horizontal translate without an `rtl:` / `ltr:` counterpart
 *   - a static `arrow-left` / `chevron-right` icon that never flips
 *
 * A single decorative mark in the bottom-navigation island is intentionally
 * physical (it draws the hand-written tick next to the raised tab). It is
 * allow-listed by file and class name; add to `ALLOWED` only with a reason.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs'

const ROOT = new URL('..', import.meta.url).pathname.replace(/\/$/, '')
const results = []
const record = (name, ok, detail) => {
  results.push({ name, ok, detail })
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`)
}

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = `${dir}/${name}`
    return statSync(path).isDirectory() ? walk(path) : [path]
  })
}

const files = walk(`${ROOT}/app`).filter((path) => path.endsWith('.vue'))

/**
 * A physical token only counts when it is a whole utility name. The negative
 * lookahead keeps logical utilities such as `ms-2`, `me-2`, `ps-2`, `pe-2`,
 * `mx-*` and `my-*` out of the audit.
 */
const PHYSICAL =
  /^-?(?:m[lr]|p[lr]|left|right|text-(?:left|right)|items-(?:left|right)|justify-(?:left|right)|border-[lr]|rounded-[lr]|space-x|origin-(?:left|right)|float-(?:left|right)|bg-gradient-to-[lr])(?:-|$)/
const TRANSLATE = /^-?translate-x(?:-|$)/

const ALLOWED = new Map([
  // The decorative flourish beside the raised tab is a drawing, not layout: it
  // deliberately hangs off the physical right edge so it reads as a brush mark.
  ['app/components/layout/AppBottomNav.vue', ['-right-[1.75rem]', 'right-[1.75rem]']],
])

const problems = []

for (const file of files) {
  const relative = file.slice(ROOT.length + 1).replaceAll('\\', '/')
  const source = readFileSync(file, 'utf8')
  const allowed = new Set(ALLOWED.get(relative) ?? [])

  // `class`, dynamic `:class`, and Vue transition class hooks all render
  // utilities. The non-greedy match tolerates multi-line class arrays.
  const classAttributes = [
    ...source.matchAll(
      /(?::?class|enter-from-class|enter-to-class|leave-from-class|leave-to-class)\s*=\s*"([\s\S]*?)"/g,
    ),
  ]

  for (const match of classAttributes) {
    const value = match[1]
    const tokens = value
      .split(/\s+/)
      .map((token) => token.replace(/^["'`[(]+|["'`,]+$/g, ''))
      .filter(Boolean)

    for (const token of tokens) {
      // Strip variant prefixes (`rtl:`, `sm:`, `group-hover:` …); the physical
      // base utility is what matters, not the condition that enables it.
      const base = token.replace(/^(?:[a-z-]+:)+/, '')
      if (!base || [...allowed].some((entry) => base.startsWith(entry))) continue

      if (PHYSICAL.test(base)) {
        problems.push(`${relative}: physical direction utility \`${token}\``)
      }

      if (TRANSLATE.test(base) && !/(?:^|:)rtl:/.test(token)) {
        const hasCounterpart = tokens.some((candidate) => {
          const candidateBase = candidate.replace(/^(?:[a-z-]+:)+/, '')
          return candidate !== token && TRANSLATE.test(candidateBase) && /(?:^|:)rtl:/.test(candidate)
        })
        if (!hasCounterpart) {
          problems.push(`${relative}: horizontal translate \`${token}\` has no rtl: counterpart`)
        }
      }
    }
  }

  // A static directional icon cannot mirror itself. Dynamic `:name="isRtl ? …"`
  // and `rtl:rotate-180` are the two supported patterns.
  for (const match of source.matchAll(/\b(?:icon|name)\s*=\s*"(arrow|chevron)-(left|right)"/g)) {
    const lineStart = source.lastIndexOf('\n', match.index) + 1
    const lineEnd = source.indexOf('\n', match.index)
    const line = source.slice(lineStart, lineEnd === -1 ? source.length : lineEnd)
    if (!/isRtl|rtl:rotate-180/.test(line)) {
      problems.push(`${relative}: static \`${match[1]}-${match[2]}\` icon never mirrors`)
    }
  }
}

record(
  'components use logical or RTL-counterpart direction utilities',
  problems.length === 0,
  problems.length ? `${problems.length} finding(s)` : `${files.length} Vue files`,
)
for (const problem of problems) console.log(`      ${problem}`)

// The preset itself must keep the default locale Persian. `ui:check` covers
// the live redirect; this catches a build that silently negotiates English.
const nuxtConfig = readFileSync(`${ROOT}/nuxt.config.ts`, 'utf8')
record('Nuxt i18n keeps Persian as the default locale', /defaultLocale:\s*'fa'/.test(nuxtConfig), "defaultLocale: 'fa'")
record(
  'browser-language negotiation is disabled for the bare URL',
  /detectBrowserLanguage:\s*false/.test(nuxtConfig),
  'detectBrowserLanguage: false',
)

const failed = results.filter((result) => !result.ok)
console.log(`\n${results.length - failed.length}/${results.length} RTL checks passed`)
process.exit(failed.length ? 1 : 0)
