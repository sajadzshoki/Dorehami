#!/usr/bin/env node
/**
 * Generate installable PWA icons from the supplied brand artwork.
 *
 *   node scripts/pwa-icons.mjs
 *
 * `any` icons keep transparency; the maskable variant puts the same trimmed mark
 * inside Android's 80% safe zone on an opaque surface, so launchers can crop to
 * a circle without clipping the calendar. ImageMagick only, like brand-mark.mjs.
 */
import { execFileSync } from 'node:child_process'
import { statSync } from 'node:fs'

const ROOT = new URL('..', import.meta.url).pathname.replace(/\/$/, '')
const SOURCE = `${ROOT}/public/brand/source.png`
try {
  statSync(SOURCE)
} catch {
  console.error(`Source artwork not found at ${SOURCE}`)
  process.exit(1)
}

const run = (args) => execFileSync('convert', args, { stdio: 'inherit' })

function trim(size, destination, extra = []) {
  run([
    SOURCE,
    '-background',
    'none',
    '-gravity',
    'center',
    '-trim',
    '+repage',
    '-bordercolor',
    'none',
    '-border',
    '7%',
    '-resize',
    `${size}x${size}`,
    '-background',
    'none',
    '-extent',
    `${size}x${size}`,
    '-strip',
    ...extra,
    destination,
  ])
  console.log(`wrote ${destination.replace(`${ROOT}/`, '')}`)
}

trim(192, `${ROOT}/public/icons/icon-192.png`)
trim(512, `${ROOT}/public/icons/icon-512.png`)
run([
  SOURCE,
  '-background',
  'none',
  '-gravity',
  'center',
  '-trim',
  '+repage',
  '-resize',
  '300x300',
  '-background',
  '#fff8f8',
  '-gravity',
  'center',
  '-extent',
  '512x512',
  '-strip',
  `${ROOT}/public/icons/maskable-512.png`,
])
console.log('wrote public/icons/maskable-512.png')
run([
  SOURCE,
  '-background',
  'none',
  '-gravity',
  'center',
  '-trim',
  '+repage',
  '-resize',
  '150x150',
  '-background',
  '#ffffff',
  '-gravity',
  'center',
  '-extent',
  '180x180',
  '-strip',
  `${ROOT}/public/icons/apple-touch-icon.png`,
])
console.log('wrote public/icons/apple-touch-icon.png')
