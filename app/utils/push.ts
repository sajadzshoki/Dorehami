/**
 * Browser-side Web Push helpers. All calls are same-origin and authenticated by
 * the httpOnly session cookie. The VAPID public key is public by design; the
 * private key never leaves the server.
 */
import type { PushConfigResponse, PushSubscriptionListResponse } from '~/types/notifications'

export function urlBase64ToUint8Array(base64: string): Uint8Array {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4)
  const normalized = (base64 + padding).replace(/-/g, '+').replace(/_/g, '/')
  const raw = atob(normalized)
  const bytes = new Uint8Array(raw.length)
  for (let index = 0; index < raw.length; index += 1) bytes[index] = raw.charCodeAt(index)
  return bytes
}

export async function fetchPushConfig(): Promise<{ enabled: boolean; publicKey: string | null }> {
  const response = await $fetch<PushConfigResponse>('/api/v1/push/config')
  return response.data
}

export async function pushSupported(): Promise<boolean> {
  return (
    typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
  )
}

/** Waits for the PWA service worker, but never forever. */
export async function serviceWorkerRegistration(): Promise<ServiceWorkerRegistration | null> {
  if (!('serviceWorker' in navigator)) return null
  const ready = navigator.serviceWorker.ready
  const timeout = new Promise<null>((resolve) => setTimeout(() => resolve(null), 8000))
  return Promise.race([ready, timeout])
}

export function serializeSubscription(subscription: PushSubscription): {
  endpoint: string
  keys: { p256dh: string; auth: string }
} | null {
  const json = subscription.toJSON()
  const p256dh = json.keys?.p256dh
  const auth = json.keys?.auth
  if (!subscription.endpoint || !p256dh || !auth) return null
  return { endpoint: subscription.endpoint, keys: { p256dh, auth } }
}

export async function savePushSubscription(subscription: PushSubscription): Promise<void> {
  const body = serializeSubscription(subscription)
  if (!body) throw new Error('invalid-subscription')
  await $fetch('/api/v1/push/subscriptions', { method: 'POST', body })
}

export async function currentPushSubscription(): Promise<PushSubscription | null> {
  const registration = await serviceWorkerRegistration()
  if (!registration) return null
  return registration.pushManager.getSubscription()
}

export async function subscribeToPush(publicKey: string): Promise<'granted' | 'denied' | 'default'> {
  const permission = await Notification.requestPermission()
  if (permission !== 'granted') return permission
  const registration = await serviceWorkerRegistration()
  if (!registration) throw new Error('no-service-worker')
  const key = urlBase64ToUint8Array(publicKey)
  const subscription =
    (await registration.pushManager.getSubscription()) ??
    (await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: key.buffer as ArrayBuffer,
    }))
  try {
    await savePushSubscription(subscription)
  } catch (error) {
    // The server refused it (e.g. the endpoint belongs to another account on a
    // shared browser). Do not leave a local subscription that looks connected.
    await subscription.unsubscribe().catch(() => undefined)
    throw error
  }
  return 'granted'
}

export async function unsubscribeFromPush(): Promise<void> {
  const subscription = await currentPushSubscription()
  if (!subscription) return
  const endpoint = subscription.endpoint
  await $fetch('/api/v1/push/subscriptions', {
    method: 'DELETE',
    query: { endpoint },
  }).catch(() => undefined)
  await subscription.unsubscribe().catch(() => undefined)
}

export async function listSubscriptions(): Promise<PushSubscriptionListResponse['data']['items']> {
  const response = await $fetch<PushSubscriptionListResponse>('/api/v1/push/subscriptions')
  return response.data.items
}
