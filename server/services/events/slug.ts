/**
 * Public URL slugs (D-08).
 *
 * One stable ASCII slug per resource, never derived from the locale and never
 * changed by a title edit (SEO-AND-PERFORMANCE §2). Persian titles have no ASCII
 * transliteration policy in this build, so an auto-generated slug is a short
 * readable prefix (when the title contains Latin characters) plus random bytes;
 * the result is opaque but stable, and clients must treat it as an identifier.
 */
import { randomBytes } from 'node:crypto'

export function slugifyAscii(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/g, '')
}

export function randomSlug(prefix: string): string {
  const base = slugifyAscii(prefix)
  return `${base || 'event'}-${randomBytes(4).toString('hex')}`
}
