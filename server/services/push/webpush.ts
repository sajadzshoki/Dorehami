/** Production adapter: standards-based Web Push via VAPID. */
import webpush from 'web-push'
import type { PushProvider, PushResult, PushTarget, PushMessage } from './types'

let configured: { subject: string; publicKey: string; privateKey: string; ttl: number } | null = null

export function configureWebPush(options: {
  subject: string
  publicKey: string
  privateKey: string
  ttl: number
}): void {
  webpush.setVapidDetails(options.subject, options.publicKey, options.privateKey)
  configured = options
}

export function createWebPushProvider(): PushProvider {
  return {
    async send(target: PushTarget, message: PushMessage): Promise<PushResult> {
      if (!configured) return { status: 'failed' }
      try {
        const response = await webpush.sendNotification(
          { endpoint: target.endpoint, keys: { p256dh: target.p256dh, auth: target.auth } },
          JSON.stringify({
            title: message.title,
            body: message.body,
            url: message.url,
            tag: message.tag,
            icon: '/icons/icon-192.png',
            badge: '/icons/icon-192.png',
          }),
          { TTL: configured.ttl, urgency: 'normal' },
        )
        return { status: 'sent', statusCode: response.statusCode }
      } catch (error) {
        const failure = error as { statusCode?: number; headers?: Record<string, string | number | undefined> }
        const statusCode = typeof failure.statusCode === 'number' ? failure.statusCode : undefined
        if (statusCode === 404 || statusCode === 410) return { status: 'gone', statusCode }
        const retryAfter = failure.headers?.['retry-after']
        return {
          status: 'failed',
          ...(statusCode === undefined ? {} : { statusCode }),
          ...(typeof retryAfter === 'string' && /^\d+$/.test(retryAfter)
            ? { retryAfterSeconds: Number(retryAfter) }
            : {}),
        }
      }
    },
  }
}
