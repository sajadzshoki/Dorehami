/**
 * Registers the app-shell service worker. Registration is deferred until load so
 * it never competes with first paint. When the browser rotates a push
 * subscription, re-register it while permission is still granted; there is no
 * prompt here (that requires a user gesture).
 */
import { fetchPushConfig, savePushSubscription, serializeSubscription, urlBase64ToUint8Array } from '~/utils/push'

export default defineNuxtPlugin(() => {
  if (!('serviceWorker' in navigator)) return

  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' }).catch(() => {
      // Registration failure only loses offline/push extras; the app still works.
    })
  })

  navigator.serviceWorker.addEventListener('message', (event) => {
    const data = event.data as { type?: string } | null
    if (data?.type !== 'dorehami:push-subscription-changed') return
    void (async () => {
      if (Notification.permission !== 'granted') return
      const config = await fetchPushConfig().catch(() => null)
      if (!config?.enabled || !config.publicKey) return
      const registration = await navigator.serviceWorker.ready.catch(() => null)
      if (!registration) return
      const subscription =
        (await registration.pushManager.getSubscription().catch(() => null)) ??
        (await registration.pushManager
          .subscribe({
            userVisibleOnly: true,
            applicationServerKey: urlBase64ToUint8Array(config.publicKey).buffer as ArrayBuffer,
          })
          .catch(() => null))
      if (!subscription || !serializeSubscription(subscription)) return
      await savePushSubscription(subscription).catch(() => undefined)
    })()
  })
})
