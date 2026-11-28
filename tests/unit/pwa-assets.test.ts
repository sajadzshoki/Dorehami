/** Phase 6 static PWA assets: install icons, offline page and cache guards. */
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8')

function pngSize(path: string): { width: number; height: number } {
  const buffer = readFileSync(new URL(`../../${path}`, import.meta.url))
  expect(buffer.subarray(1, 4).toString('ascii')).toBe('PNG')
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) }
}

describe('PWA assets', () => {
  it('ships the install icons at their declared sizes', () => {
    expect(pngSize('public/icons/icon-192.png')).toEqual({ width: 192, height: 192 })
    expect(pngSize('public/icons/icon-512.png')).toEqual({ width: 512, height: 512 })
    expect(pngSize('public/icons/maskable-512.png')).toEqual({ width: 512, height: 512 })
    expect(pngSize('public/icons/apple-touch-icon.png')).toEqual({ width: 180, height: 180 })
  })

  it('declares a maskable icon in the dynamic manifest', () => {
    const manifest = read('server/routes/manifest.webmanifest.ts')
    expect(manifest).toContain("purpose: 'maskable'")
    expect(manifest).toContain("src: '/icons/icon-192.png'")
    expect(manifest).toContain("display: 'standalone'")
    expect(manifest).toContain("start_url: '/fa/app'")
  })

  it('never caches the API, auth pages or private app shells', () => {
    const sw = read('public/sw.js')
    expect(sw).toContain("url.pathname.startsWith('/api/')")
    expect(sw).toContain('isCacheableNavigation')
    // The allowlist is explicit; these routes must not be in it.
    expect(sw).not.toMatch(/isCacheableNavigation[\s\S]{0,400}\/app/)
    expect(sw).toContain('(app|notifications|organizer|messages|admin|login|auth)')
    expect(sw).toContain("'/offline.html'")
    expect(sw).toContain("request.method !== 'GET'")
  })

  it('serves a bilingual offline page and validates push URLs', () => {
    const offline = read('public/offline.html')
    expect(offline).toContain('اتصال اینترنت قطع است')
    expect(offline).toContain('You are offline')
    const sw = read('public/sw.js')
    expect(sw).toContain('function safePushUrl')
    expect(sw).toContain("value.startsWith('//')")
  })
})
