#!/usr/bin/env node
/**
 * Regenerate the brand mark derivatives from the supplied artwork.
 *
 *   put the original logo at public/brand/source.png
 *   node scripts/brand-mark.mjs
 *
 * The source is a square PNG with transparency around the artwork. The visible
 * mark does not fill the square (it sits inset with room for the speech lines), so
 * a plain resize leaves a wide margin at small sizes. This script trims to the
 * artwork with a small, even border and writes:
 *
 *   public/brand/mark-512.webp   header, footer, OG fallback
 *   public/brand/mark-256.webp   favicon.svg (referenced by the browser icon)
 *   public/brand/touch-icon.png  iOS home screen
 *
 * ImageMagick (`convert`) is the only external tool; it is already used by
 * `scripts/media-build.mjs` in this repo, so no new dependency is introduced.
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

/** Trim the transparent margin, then re-pad so the mark never touches the edge. */
function trim(source, size, destination, extra = []) {
  run([
    source,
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

trim(SOURCE, 512, `${ROOT}/public/brand/mark-512.webp`, ['-quality', '90'])
trim(SOURCE, 256, `${ROOT}/public/brand/mark-256.webp`, ['-quality', '90'])
trim(SOURCE, 180, `${ROOT}/public/brand/touch-icon.png`)
