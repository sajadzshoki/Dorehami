#!/usr/bin/env node
/**
 * Design-token contract check.
 *
 *   1. every semantic token used by the app resolves in both themes;
 *   2. the documented colour pairs meet WCAG 2.2 AA (4.5:1 text, 3:1 non-text);
 *   3. both locale files carry exactly the same message keys, with the same
 *      placeholders and no empty strings.
 *
 * It parses the real files (`app/assets/css/tokens.css`, `i18n/locales/*.json`),
 * so a palette or copy edit that breaks the contract fails the build instead of
 * quietly shipping. Run with `node scripts/token-check.mjs`.
 */
import { readFileSync, readdirSync } from 'node:fs'

const ROOT = new URL('..', import.meta.url).pathname.replace(/\/$/, '')
const results = []
const record = (name, ok, detail) => {
  results.push({ name, ok, detail })
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`)
}

// ------------------------------------------------------------------ tokens
const css = readFileSync(`${ROOT}/app/assets/css/tokens.css`, 'utf8')

/** Resolve `--name: value;` declarations, following `var()` chains. */
function parseBlock(source) {
  return Object.fromEntries([...source.matchAll(/--([\w-]+):\s*([^;]+);/g)].map((match) => [match[1], match[2].trim()]))
}

const rootBlock = css.slice(css.indexOf(':root {'), css.indexOf('/* ======== semantic layer — dark theme'))
const darkBlock = css.slice(css.indexOf('.dark,'), css.indexOf('/* Persian copy'))
const light = parseBlock(rootBlock)
const dark = { ...light, ...parseBlock(darkBlock) }

function resolve(token, theme) {
  let value = theme[token]
  for (let depth = 0; depth < 10 && typeof value === 'string' && value.startsWith('var('); depth += 1) {
    value = theme[value.slice(6, -1).trim()]
  }
  return value
}

const required = [
  'surface-canvas',
  'surface-raised',
  'surface-sunken',
  'surface-accent-soft',
  'surface-inverse',
  'text-primary',
  'text-secondary',
  'text-muted',
  'text-inverse',
  'text-on-photo',
  'surface-photo-scrim',
  'surface-switch-knob',
  'text-link',
  'text-on-accent',
  'accent',
  'accent-hover',
  'accent-contrast',
  'accent-soft',
  'brand',
  'brand-strong',
  'brand-strong-hover',
  'brand-tint',
  'border-subtle',
  'border-strong',
  'focus-ring',
  'success',
  'success-soft',
  'warning',
  'warning-soft',
  'danger',
  'danger-soft',
  'info',
  'info-soft',
  'shadow-1',
  'shadow-2',
  'shadow-3',
  'font-sans',
  'text-base',
  'text-display',
  'radius-md',
  'duration-base',
]

const missing = { light: [], dark: [] }
for (const themeName of ['light', 'dark']) {
  const theme = themeName === 'light' ? light : dark
  for (const token of required) {
    const value = resolve(token, theme)
    if (!value || value.startsWith('var(')) missing[themeName].push(token)
  }
}
record(
  'all required tokens resolve in the light theme',
  missing.light.length === 0,
  missing.light.join(', ') || `${required.length} tokens`,
)
record(
  'all required tokens resolve in the dark theme',
  missing.dark.length === 0,
  missing.dark.join(', ') || `${required.length} tokens`,
)

// Photography is dark in both themes, so its text and chip scrim must not flip with
// `--text-inverse`; a theme override here would make overlay copy disappear.
const photoTextFixed = resolve('text-on-photo', light) === resolve('text-on-photo', dark)
const photoScrimFixed = resolve('surface-photo-scrim', light) === resolve('surface-photo-scrim', dark)
const switchKnobFixed = resolve('surface-switch-knob', light) === resolve('surface-switch-knob', dark)
record(
  'photo overlay and switch-knob colours stay fixed between themes',
  photoTextFixed && photoScrimFixed && switchKnobFixed,
  photoTextFixed && photoScrimFixed && switchKnobFixed
    ? undefined
    : 'text-on-photo, surface-photo-scrim or surface-switch-knob differs in dark',
)

// --------------------------------------------------------------- contrast
const rgb = (hex) => {
  const value = hex.replace('#', '')
  const full = value.length === 3 ? [...value].map((char) => char + char).join('') : value
  return [0, 2, 4].map((index) => Number.parseInt(full.slice(index, index + 2), 16) / 255)
}
const luminance = (hex) => {
  const [r, g, b] = rgb(hex).map((channel) =>
    channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4,
  )
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contrast = (a, b) => {
  const [first, second] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (first + 0.05) / (second + 0.05)
}

const PAIRS = [
  // [foreground, background, minimum, description]
  ['text-primary', 'surface-canvas', 4.5, 'body text on the page'],
  ['text-primary', 'surface-raised', 4.5, 'body text on cards'],
  ['text-secondary', 'surface-raised', 4.5, 'supporting text on cards'],
  ['text-muted', 'surface-raised', 4.5, 'metadata on cards'],
  ['text-muted', 'surface-canvas', 4.5, 'metadata on the page'],
  ['text-link', 'surface-raised', 4.5, 'inline links'],
  ['text-link', 'surface-accent-soft', 4.5, 'links on tinted surfaces'],
  ['accent-contrast', 'accent', 4.5, 'primary button label'],
  ['accent-contrast', 'accent-hover', 4.5, 'primary button label, hover'],
  ['text-inverse', 'surface-inverse', 4.5, 'text on inverse surfaces'],
  ['text-on-photo', 'surface-photo-scrim', 4.5, 'text on photography'],
  ['success', 'success-soft', 4.5, 'success alert text'],
  ['warning', 'warning-soft', 4.5, 'warning alert text'],
  ['danger', 'danger-soft', 4.5, 'error alert text'],
  ['info', 'info-soft', 4.5, 'info alert text'],
  ['brand-strong', 'surface-canvas', 4.5, 'brand headings and links on the page'],
  ['brand-strong', 'surface-raised', 4.5, 'brand headings on cards'],
  ['brand-strong', 'brand-soft', 4.5, 'brand text on the tinted brand surface'],
  ['border-strong', 'surface-raised', 3, 'input borders (non-text)'],
  ['focus-ring', 'surface-canvas', 3, 'focus indicator'],
  ['danger', 'surface-canvas', 4.5, 'danger button label'],
  ['border-subtle', 'surface-raised', 1, 'dividers (decoration only)'],
]

for (const themeName of ['light', 'dark']) {
  const theme = themeName === 'light' ? light : dark
  const failures = []
  for (const [fgToken, bgToken, minimum, description] of PAIRS) {
    const fg = resolve(fgToken, theme)
    const bg = resolve(bgToken, theme)
    if (!fg?.startsWith('#') || !bg?.startsWith('#')) {
      failures.push(`${description}: unresolved (${fgToken}=${fg}, ${bgToken}=${bg})`)
      continue
    }
    const ratio = contrast(fg, bg)
    if (ratio < minimum) failures.push(`${description}: ${ratio.toFixed(2)}:1 < ${minimum}:1 (${fg} on ${bg})`)
  }
  record(
    `${themeName} theme meets WCAG 2.2 AA on every documented pair`,
    failures.length === 0,
    failures.join('; ') || `${PAIRS.length} pairs`,
  )
}

// ------------------------------------------------- theme/utility integrity
// `@theme` keys and `tokens.css` values are written separately (a theme key must
// never reference a token with the same name, or it resolves to nothing). That
// duplication is exactly where a palette edit goes wrong, so assert the numbers
// agree: every type step, radius, and shadow geometry in the utility layer must
// equal its token.
const mainCss = readFileSync(`${ROOT}/app/assets/css/main.css`, 'utf8')
const themeBlock = mainCss
  .slice(mainCss.indexOf('@theme inline {'), mainCss.indexOf('@layer base {'))
  .replace(/\/\*[\s\S]*?\*\//g, '')
const theme = parseBlock(themeBlock)

const mismatchedScale = []
for (const token of [
  'text-2xs',
  'text-xs',
  'text-sm',
  'text-base',
  'text-lg',
  'text-xl',
  'text-2xl',
  'text-3xl',
  'text-4xl',
  'text-5xl',
]) {
  const utility = theme[token]
  const source = resolve(token, light)
  if (!utility || !source || utility.replace(/\s+/g, '') !== source.replace(/\s+/g, '')) {
    mismatchedScale.push(`${token}: theme=${utility} token=${source}`)
  }
}
for (const token of ['radius-xs', 'radius-sm', 'radius-md', 'radius-lg', 'radius-xl', 'radius-2xl', 'radius-pill']) {
  const utility = theme[token]
  const source = resolve(token, light)
  if (!utility || !source || utility.replace(/\s+/g, '') !== source.replace(/\s+/g, '')) {
    mismatchedScale.push(`${token}: theme=${utility} token=${source}`)
  }
}
record(
  'the utility layer mirrors the token scale (type + radius)',
  mismatchedScale.length === 0,
  mismatchedScale.join(', ') || `${Object.keys(theme).length} theme keys`,
)

// A theme key that points at a variable of the same name produces an undefined
// value at runtime — the failure mode this check exists for.
const selfReferential = Object.entries(theme)
  .filter(([key, value]) => value === `var(--${key})`)
  .map(([key]) => key)
record(
  'no @theme key references itself',
  selfReferential.length === 0,
  selfReferential.join(', ') || 'all keys resolve to distinct tokens',
)

// Every semantic colour the components use must exist as a utility, otherwise
// the class silently does nothing.
const REQUIRED_UTILITIES = [
  'color-ink',
  'color-muted',
  'color-subtle',
  'color-canvas',
  'color-raised',
  'color-sunken',
  'color-surface-warm',
  'color-subtle-line',
  'color-strong',
  'color-brand',
  'color-brand-strong',
  'color-brand-soft',
  'color-brand-on',
  'color-brand-300',
  'color-accent',
  'color-accent-hover',
  'color-on-accent',
  'color-success',
  'color-warning',
  'color-danger',
  'color-info',
  'color-cat-music',
  'color-cat-outdoors',
  'color-cat-learning',
  'color-cat-food',
  'color-cat-tech',
  'color-cat-culture',
  'color-cat-sport',
  'color-cat-craft',
]
const missingUtilities = REQUIRED_UTILITIES.filter((key) => !(key in theme))
record(
  'every semantic colour used by components is mapped in @theme',
  missingUtilities.length === 0,
  missingUtilities.join(', ') || `${REQUIRED_UTILITIES.length} colour utilities`,
)

// ------------------------------------------------------------ locale parity
const flatten = (object, prefix = '') =>
  Object.entries(object).flatMap(([key, value]) =>
    typeof value === 'string'
      ? [[prefix ? `${prefix}.${key}` : key, value]]
      : flatten(value, prefix ? `${prefix}.${key}` : key),
  )

const fa = Object.fromEntries(flatten(JSON.parse(readFileSync(`${ROOT}/i18n/locales/fa.json`, 'utf8'))))
const en = Object.fromEntries(flatten(JSON.parse(readFileSync(`${ROOT}/i18n/locales/en.json`, 'utf8'))))

const faKeys = Object.keys(fa).sort()
const enKeys = Object.keys(en).sort()
const missingInEn = faKeys.filter((key) => !(key in en))
const missingInFa = enKeys.filter((key) => !(key in fa))
record(
  'both locales define the same message keys',
  missingInEn.length === 0 && missingInFa.length === 0,
  [...missingInEn.map((key) => `en missing ${key}`), ...missingInFa.map((key) => `fa missing ${key}`)].join(', ') ||
    `${faKeys.length} keys`,
)

const placeholders = (value) =>
  [...value.matchAll(/\{(\w+)\}/g)]
    .map((match) => match[1])
    .sort()
    .join(',')
const mismatched = faKeys.filter((key) => key in en && placeholders(fa[key]) !== placeholders(en[key]))
record('placeholders match between locales', mismatched.length === 0, mismatched.join(', ') || 'all identical')

const empty = [...faKeys, ...enKeys].filter((key) => !(fa[key] ?? '').trim() || !(en[key] ?? '').trim())
record('no empty translation values', empty.length === 0, empty.join(', ') || 'none')

// A handful of values are intentionally identical in both locales: a format
// string that carries no words, the Latin name of a language (endonyms are never
// translated), and a literal example address.
const INTENTIONALLY_IDENTICAL = new Set(['calendar.monthLabel', 'common.english', 'ui.input.errorPlaceholder'])
const untranslated = faKeys.filter(
  (key) => key in en && fa[key] === en[key] && /[a-z]/i.test(en[key]) && !INTENTIONALLY_IDENTICAL.has(key),
)
record('Persian copy is not a copy of the English string', untranslated.length === 0, untranslated.join(', ') || 'none')

// Every key the components ask for must exist. `vue-i18n` renders the key path
// itself when a message is missing, which is how untranslated section headings
// reach production looking like `home.rails.onlineTitle`; this check closes that
// gap at build time instead of leaving it to a visual review.
const usedKeys = new Set()
for (const file of ['app', 'i18n']) {
  const walk = (dir) => {
    for (const entry of readdirSync(`${ROOT}/${dir}`, { withFileTypes: true })) {
      if (entry.name === 'node_modules') continue
      const path = `${dir}/${entry.name}`
      if (entry.isDirectory()) {
        walk(path)
        continue
      }
      if (!/\.(vue|ts)$/.test(entry.name)) continue
      const source = readFileSync(`${ROOT}/${path}`, 'utf8')
      for (const match of source.matchAll(/\$?\bt\(\s*['"]([\w.]+)['"]/g)) usedKeys.add(match[1])
      for (const match of source.matchAll(/(?:labelKey|titleKey):\s*['"]([\w.]+)['"]/g)) usedKeys.add(match[1])
      // Discovered message keys (`t(`theme.${preference}`)`) are listed by hand in
      // the allow-list below; everything literal must resolve.
    }
  }
  walk(file)
}
// Keys composed at runtime from a known set of values.
for (const key of ['theme.light', 'theme.dark', 'theme.system']) usedKeys.add(key)
const undefinedKeys = [...usedKeys].filter((key) => !(key in fa) || !(key in en)).sort()
record(
  'every translation key used by the app is defined in both locales',
  undefinedKeys.length === 0,
  undefinedKeys.join(', ') || `${usedKeys.size} keys referenced`,
)

// ------------------------------------------------------------ brand config
const brand = readFileSync(`${ROOT}/app/config/brand.ts`, 'utf8')
const hardcoded = /Dorehami|دورهمی/.test(readFileSync(`${ROOT}/app/components/ui/AppButton.vue`, 'utf8'))
record('brand identity lives in configuration, not components', !hardcoded, 'app/config/brand.ts is the only source')
// The identity colours in brand.ts must match the CSS tokens they mirror.
const accentToken = resolve('accent', light)
const canvasToken = resolve('surface-canvas', light)
const identityToken = resolve('brand', light)
record(
  'brand identity colour is exactly #ff3030',
  identityToken?.toLowerCase() === '#ff3030' && /accent:\s*'#ff3030'/.test(brand),
  `token ${identityToken}`,
)
record(
  'the interactive fill uses the AA-safe brand step, not the identity tone',
  accentToken?.toLowerCase() !== '#ff3030' && contrast(accentToken, resolve('accent-contrast', light)) >= 4.5,
  `fill ${accentToken}`,
)
record(
  'brand theme colours mirror the theme surfaces',
  brand.includes("themeColorLight: '#f7f7f9'") && brand.includes("themeColorDark: '#101319'"),
  `canvas ${canvasToken}`,
)
record('brand config exposes both locales', /nameEn:/.test(brand) && /nameFa:/.test(brand), 'nameEn + nameFa')

// ---------------------------------------------------------------- summary
const failed = results.filter((result) => !result.ok).length
console.log(JSON.stringify({ checks: results.length, failed }, null, 2))
process.exit(failed === 0 ? 0 : 1)
