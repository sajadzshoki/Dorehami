/**
 * Development/test SMS adapter (ADR-0015).
 *
 * It **never** reports a code back to the client. In `development` it writes the
 * code to the process log through the redaction-safe `sms.mock` event so the
 * developer can finish the flow locally; that path is impossible in production
 * because `parseConfig` rejects `SMS_PROVIDER=mock` there (T-22). In `test` it
 * records deliveries in memory so assertions can read them rather than scraping
 * logs.
 *
 * A failure switch exists for tests: `failNext` makes the next send throw, which
 * is how the "provider failure is an honest error" requirement is tested.
 */
import { randomUUID } from 'node:crypto'
import type { SmsOtpMessage, SmsProvider } from './types'
import { SmsDeliveryError } from './types'

export interface MockDelivery {
  id: string
  phone: string
  code: string
  locale: 'fa' | 'en'
  body: string
}

export interface MockSmsProvider extends SmsProvider {
  /** Deliveries in this process, oldest first (tests only). */
  readonly deliveries: MockDelivery[]
  /** Number of remaining forced failures. */
  failNext: number
  /** Last deliveries for a number, newest first. */
  lastFor(phone: string): MockDelivery | undefined
  reset(): void
}

export interface MockProviderOptions {
  /** Called after each delivery; used by the dev HTTP surface and by tests. */
  onDeliver?: (delivery: MockDelivery) => void
}

export function createMockProvider(options: MockProviderOptions = {}): MockSmsProvider {
  const deliveries: MockDelivery[] = []
  const provider: MockSmsProvider = {
    name: 'mock',
    deliveries,
    failNext: 0,
    lastFor(phone: string) {
      return [...deliveries].reverse().find((delivery) => delivery.phone === phone)
    },
    reset() {
      deliveries.length = 0
      provider.failNext = 0
    },
    async sendOtp(message: SmsOtpMessage): Promise<void> {
      if (provider.failNext > 0) {
        provider.failNext -= 1
        throw new SmsDeliveryError('mock_failure')
      }
      const delivery: MockDelivery = {
        id: randomUUID(),
        phone: message.phone,
        code: message.code,
        locale: message.locale,
        body: `${message.code} (${message.ttlSeconds}s)`,
      }
      deliveries.push(delivery)
      options.onDeliver?.(delivery)
    },
  }
  return provider
}
