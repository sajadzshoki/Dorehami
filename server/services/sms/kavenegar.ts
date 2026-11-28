/**
 * Kavenegar SMS adapter (ADR-0015). Chosen in Phase 0/1; Phase 3 implements it.
 *
 * Why the plain REST endpoint instead of the vendor SDK: it is one POST, it has
 * no transitive dependencies, and the failure surface stays explicit. The
 * contract from ADR-0015 is what matters, not the transport.
 *
 * Security notes:
 *  - The API key travels in the URL path the vendor requires; the URL is never
 *    logged. On failure we log the HTTP status and the vendor's numeric status
 *    only, never the response body (it can echo the recipient number).
 *  - A 200 response can still mean "not sent": Kavenegar returns `return.status`
 *    (200 = queued). Any other status is treated as a delivery failure, so a
 *    half-success can never become a client-visible success.
 *  - Timeout is bounded: a hanging provider must not hold an OTP request open.
 */
import type { SmsOtpMessage, SmsProvider } from './types'
import { SmsDeliveryError, otpMessageBody } from './types'

const ENDPOINT = 'https://api.kavenegar.com/v1'

export interface KavenegarConfig {
  apiKey: string
  sender: string
  brandName: string
  /** Injected in tests; production uses global fetch. */
  fetchImpl?: typeof fetch
  timeoutMs?: number
}

export function createKavenegarProvider(config: KavenegarConfig): SmsProvider {
  const doFetch = config.fetchImpl ?? fetch
  const timeoutMs = config.timeoutMs ?? 8_000

  return {
    name: 'kavenegar',
    async sendOtp(message: SmsOtpMessage): Promise<void> {
      const text = otpMessageBody(config.brandName, message.code, message.ttlSeconds, message.locale)
      const body = new URLSearchParams({
        receptor: message.phone,
        sender: config.sender,
        message: text,
      })

      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), timeoutMs)
      let response: Response
      try {
        response = await doFetch(`${ENDPOINT}/${encodeURIComponent(config.apiKey)}/sms/send.json`, {
          method: 'POST',
          headers: { 'content-type': 'application/x-www-form-urlencoded; charset=utf-8' },
          body,
          signal: controller.signal,
        })
      } catch {
        // Network error/timeout: the request may or may not have been delivered.
        // Either way the client must not be told it succeeded.
        throw new SmsDeliveryError('network')
      } finally {
        clearTimeout(timer)
      }

      if (!response.ok) throw new SmsDeliveryError(`http_${response.status}`)

      let payload: unknown
      try {
        payload = await response.json()
      } catch {
        throw new SmsDeliveryError('invalid_response')
      }

      const status = (payload as { return?: { status?: unknown } })?.return?.status
      if (status !== 200) {
        throw new SmsDeliveryError(typeof status === 'number' ? `status_${status}` : 'unknown_status')
      }
    },
  }
}
