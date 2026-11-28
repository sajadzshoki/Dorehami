/** Phase 8: a stored push endpoint is an outbound request target, not free text. */
import { describe, expect, it } from 'vitest'
import { isAllowedPushEndpoint } from '../../server/services/push/subscriptions'

describe('push endpoint allow-list', () => {
  it.each([
    'https://fcm.googleapis.com/fcm/send/abc',
    'https://updates.push.services.mozilla.com/wpush/v2/abc',
    'https://web.push.apple.com/abc',
    'https://wns2-abc.notify.windows.com/w/?token=abc',
  ])('accepts a known provider: %s', (endpoint) => {
    expect(isAllowedPushEndpoint(endpoint)).toBe(true)
  })

  it.each([
    'http://fcm.googleapis.com/fcm/send/abc',
    'https://evil.example/send/abc',
    'https://fcm.googleapis.com.evil.example/send/abc',
    'https://127.0.0.1/send/abc',
    'https://localhost/send/abc',
    'https://169.254.169.254/latest/meta-data',
    'https://fcm.googleapis.com@evil.example/send/abc',
    'not a url',
  ])('rejects %s', (endpoint) => {
    expect(isAllowedPushEndpoint(endpoint)).toBe(false)
  })
})
