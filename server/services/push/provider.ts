/** Provider selection + a deterministic injection point for tests. */
import { getAppConfig } from '../../utils/config'
import { configureWebPush, createWebPushProvider } from './webpush'
import type { PushProvider } from './types'

let override: PushProvider | null = null
let cached: PushProvider | null = null
let cachedFor = ''

export function setPushProviderForTests(provider: PushProvider | null): void {
  override = provider
}

/** Returns null when VAPID is not configured; callers treat push as disabled. */
export function getPushProvider(): PushProvider | null {
  if (override) return override
  const current = getAppConfig()
  if (!current.pushEnabled) return null
  if (!current.vapidPublicKey || !current.vapidPrivateKey || !current.vapidSubject) return null
  const key = `${current.vapidSubject}:${current.vapidPublicKey}`
  if (!cached || cachedFor !== key) {
    configureWebPush({
      subject: current.vapidSubject,
      publicKey: current.vapidPublicKey,
      privateKey: current.vapidPrivateKey,
      ttl: current.pushTtlSeconds,
    })
    cached = createWebPushProvider()
    cachedFor = key
  }
  return cached
}

/** Test hook: forget the configured provider after env changes. */
export function resetPushProviderCache(): void {
  override = null
  cached = null
  cachedFor = ''
}
