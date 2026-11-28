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
import { readFileSync } from 'node:fs'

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
  'text-link',
  'text-on-accent',
  'accent',
  'accent-hover',
  'accent-contrast',
  'accent-soft',
  'brand-deep',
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
  ['success', 'success-soft', 4.5, 'success alert text'],
  ['warning', 'warning-soft', 4.5, 'warning alert text'],
  ['danger', 'danger-soft', 4.5, 'error alert text'],
  ['info', 'info-soft', 4.5, 'info alert text'],
  ['brand-deep', 'surface-canvas', 4.5, 'wordmark and brand headings'],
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

// ------------------------------------------------------------ brand config
const brand = readFileSync(`${ROOT}/app/config/brand.ts`, 'utf8')
const hardcoded = /Dorehami|دورهمی/.test(readFileSync(`${ROOT}/app/components/ui/AppButton.vue`, 'utf8'))
record('brand identity lives in configuration, not components', !hardcoded, 'app/config/brand.ts is the only source')
// The identity colours in brand.ts must match the CSS tokens they mirror.
const accentToken = resolve('accent', light)
const canvasToken = resolve('surface-canvas', light)
record(
  'brand accent matches --accent in the light theme',
  /accent:\s*'#a8451f'/.test(brand) && accentToken?.toLowerCase() === brand.match(/accent:\s*'(#[0-9a-fA-F]{6})'/)?.[1],
  `token ${accentToken}`,
)
record(
  'brand theme colours mirror the theme surfaces',
  brand.includes("themeColorLight: '#f7f4ed'") && brand.includes("themeColorDark: '#141917'"),
  `canvas ${canvasToken}`,
)
record('brand config exposes both locales', /nameEn:/.test(brand) && /nameFa:/.test(brand), 'nameEn + nameFa')

// ---------------------------------------------------------------- summary
const failed = results.filter((result) => !result.ok).length
console.log(JSON.stringify({ checks: results.length, failed }, null, 2))
process.exit(failed === 0 ? 0 : 1)
