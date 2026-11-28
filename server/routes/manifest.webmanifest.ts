/**
 * Web App Manifest. Served dynamically so the name, description and theme
 * colours stay in one place (`app/config/brand.ts`, ADR-0019) and so the
 * response can carry the correct content type and caching policy.
 */
import { brand } from '../../app/config/brand'

export default defineEventHandler((event) => {
  setResponseHeader(event, 'content-type', 'application/manifest+json; charset=utf-8')
  setResponseHeader(event, 'cache-control', 'public, max-age=300')
  return {
    id: '/',
    name: `${brand.nameFa} · ${brand.nameEn}`,
    short_name: brand.nameFa,
    description: brand.taglineFa,
    lang: 'fa',
    dir: 'rtl',
    start_url: '/fa/app',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait-primary',
    background_color: brand.themeColorLight,
    theme_color: brand.themeColorLight,
    categories: ['social', 'events'],
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  }
})
