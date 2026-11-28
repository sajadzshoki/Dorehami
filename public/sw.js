/*
 * Dorehami app-shell service worker (Phase 6, ADR-0014).
 *
 * Privacy rule: the Cache API is public to every script on this origin and
 * survives sign-out, so it is treated as a shared cache.
 *   - never cache /api/ (including media signed URLs), non-GET responses,
 *     authenticated pages, notifications, messages, organizer/admin pages;
 *   - only cache HTML for an explicit allowlist of public marketing/discovery
 *     routes, and only when the response is not private/no-store;
 *   - hashed /_nuxt/ assets and public images are cache-first.
 *
 * Offline navigation falls back to a static bilingual offline page.
 */
const VERSION = 'dorehami-v1'
const SHELL_CACHE = `${VERSION}-shell`
const RUNTIME_CACHE = `${VERSION}-public`
const SHELL = ['/offline.html', '/favicon.svg', '/brand/mark-256.webp', '/icons/icon-192.png']

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => !key.startsWith(VERSION)).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  )
})

function withoutLocale(pathname) {
  const stripped = pathname.replace(/^\/(fa|en)(?=\/|$)/, '')
  return stripped === '' ? '/' : stripped
}

/** Conservative allowlist: public discovery/marketing HTML only. */
function isCacheableNavigation(pathname) {
  const path = withoutLocale(pathname)
  return path === '/' || /^\/(discover|events|calendar|about|terms|privacy)(\/|$)/.test(path)
}

function isPrivate(pathname) {
  const path = withoutLocale(pathname)
  return /^\/(app|notifications|organizer|messages|admin|login|auth)(\/|$)/.test(path)
}

function isStaticAsset(request, url) {
  if (url.pathname.startsWith('/_nuxt/')) return true
  if (url.pathname.startsWith('/icons/') || url.pathname.startsWith('/brand/')) return true
  if (url.pathname === '/favicon.svg' || url.pathname === '/manifest.webmanifest') return false
  return ['style', 'script', 'font', 'image'].includes(request.destination)
}

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/dev/')) return

  if (request.mode === 'navigate') {
    event.respondWith(
      (async () => {
        try {
          const response = await fetch(request)
          const cacheControl = response.headers.get('cache-control') || ''
          if (response.ok && isCacheableNavigation(url.pathname) && !/no-store|private/i.test(cacheControl)) {
            const cache = await caches.open(RUNTIME_CACHE)
            await cache.put(request, response.clone())
          }
          return response
        } catch {
          // Defence in depth: a private navigation must never be answered from
          // the shared cache even if an older version cached it by mistake.
          const cached = isPrivate(url.pathname) ? null : await caches.match(request)
          if (cached) return cached
          const offline = await caches.match('/offline.html')
          return offline || new Response('Offline', { status: 503, headers: { 'content-type': 'text/plain' } })
        }
      })(),
    )
    return
  }

  if (!isStaticAsset(request, url) || isPrivate(url.pathname)) return

  event.respondWith(
    (async () => {
      const cached = await caches.match(request)
      if (cached) return cached
      try {
        const response = await fetch(request)
        if (response.ok) {
          const cache = await caches.open(RUNTIME_CACHE)
          await cache.put(request, response.clone())
        }
        return response
      } catch {
        return new Response('', { status: 504 })
      }
    })(),
  )
})

function safePushUrl(value) {
  if (typeof value !== 'string' || value.length > 300) return '/'
  if (!value.startsWith('/') || value.startsWith('//') || value.includes('\\')) return '/'
  return value
}

self.addEventListener('push', (event) => {
  let payload = {}
  try {
    payload = event.data ? event.data.json() : {}
  } catch {
    payload = {}
  }
  const title = typeof payload.title === 'string' ? payload.title.slice(0, 120) : 'دورهمی'
  const body = typeof payload.body === 'string' ? payload.body.slice(0, 300) : ''
  const tag = typeof payload.tag === 'string' ? payload.tag.slice(0, 120) : 'dorehami'
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      tag,
      data: { url: safePushUrl(payload.url) },
      icon: '/icons/icon-192.png',
      badge: '/icons/icon-192.png',
      dir: 'rtl',
      lang: 'fa',
    }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const target = safePushUrl(event.notification.data && event.notification.data.url)
  event.waitUntil(
    (async () => {
      const clientList = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      for (const client of clientList) {
        if ('focus' in client) {
          await client.navigate(target).catch(() => undefined)
          return client.focus()
        }
      }
      return self.clients.openWindow(target)
    })(),
  )
})

function base64UrlToBytes(value) {
  const padding = '='.repeat((4 - (value.length % 4)) % 4)
  const normalized = (value + padding).replace(/-/g, '+').replace(/_/g, '/')
  const raw = atob(normalized)
  const bytes = new Uint8Array(raw.length)
  for (let index = 0; index < raw.length; index += 1) bytes[index] = raw.charCodeAt(index)
  return bytes
}

/**
 * The push service rotated the endpoint while the app may be closed. Re-create
 * the subscription and save it with the existing same-origin session cookie.
 * Failures are silent here; the next app visit (or the preferences switch) can
 * repair the subscription, and nothing is cached.
 */
async function refreshPushSubscription() {
  const config = await fetch('/api/v1/push/config', { credentials: 'same-origin' })
    .then((response) => (response.ok ? response.json() : null))
    .catch(() => null)
  if (!config?.data?.enabled || !config.data.publicKey) return
  let subscription = await self.registration.pushManager.getSubscription()
  if (!subscription) {
    subscription = await self.registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: base64UrlToBytes(config.data.publicKey).buffer,
    })
  }
  if (!subscription) return
  const json = subscription.toJSON()
  if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) return
  await fetch('/api/v1/push/subscriptions', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      endpoint: json.endpoint,
      keys: { p256dh: json.keys.p256dh, auth: json.keys.auth },
    }),
  })
}

self.addEventListener('pushsubscriptionchange', (event) => {
  event.waitUntil(
    Promise.all([
      refreshPushSubscription().catch(() => undefined),
      self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
        for (const client of clientList) client.postMessage({ type: 'dorehami:push-subscription-changed' })
      }),
    ]),
  )
})
