/**
 * SMS port (ADR-0015). Domain code calls `sendOtp` and never a vendor SDK.
 *
 * Contract:
 *  - Resolve → the provider accepted the message for delivery.
 *  - Reject  → `SmsDeliveryError`; the API answers `PROVIDER_UNAVAILABLE` and
 *    never reports success (T-22). A partially-accepted batch is a rejection.
 *  - A provider never receives the raw code in a log; it is sent to the phone.
 */
export interface SmsOtpMessage {
  /** E.164 number, already normalized. */
  phone: string
  code: string
  /** Seconds until the code expires, for the message body. */
  ttlSeconds: number
  locale: 'fa' | 'en'
}

export interface SmsProvider {
  readonly name: 'kavenegar' | 'mock'
  sendOtp(message: SmsOtpMessage): Promise<void>
}

export class SmsDeliveryError extends Error {
  /** Provider error code only — never the payload or the code. */
  readonly providerCode: string | undefined
  constructor(providerCode?: string) {
    super('SMS delivery failed')
    this.name = 'SmsDeliveryError'
    this.providerCode = providerCode
  }
}

/**
 * The message text. Only the code, the product name, the expiry and the
 * "ignore if not requested" line — exactly what SECURITY-BASELINE §2 allows.
 * Persian is authored, not machine-translated, because that is the product voice.
 */
export function otpMessageBody(brandName: string, code: string, ttlSeconds: number, locale: 'fa' | 'en'): string {
  const minutes = Math.max(1, Math.round(ttlSeconds / 60))
  if (locale === 'fa') {
    const expiry = String(minutes).replace(/[0-9]/g, (digit) => String.fromCharCode(0x06f0 + Number(digit)))
    return `کد ورود شما به ${brandName}: ${code}\nاین کد تا ${expiry} دقیقه معتبر است. اگر درخواست نداده‌اید، نادیده بگیرید.`
  }
  return `Your ${brandName} sign-in code: ${code}\nValid for ${minutes} minutes. If you did not request it, ignore this message.`
}
