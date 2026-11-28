import { describe, expect, it } from 'vitest'
import { createKavenegarProvider } from '../../server/services/sms/kavenegar'
import { createMockProvider } from '../../server/services/sms/mock'
import { SmsDeliveryError, otpMessageBody } from '../../server/services/sms/types'
import { brand } from '../../app/config/brand'

// SECURITY-BASELINE §2 / ADR-0015: the message carries the code, the product
// name and the expiry — nothing else — and a provider that did not accept the
// message must never be reported as success.
describe('OTP message body', () => {
  it('contains the code, the localized brand name and a rounded expiry', () => {
    const fa = otpMessageBody(brand.nameFa, '123456', 300, 'fa')
    expect(fa).toContain('123456')
    expect(fa).toContain(brand.nameFa)
    expect(fa).toContain('۵') // five minutes, in Persian digits
    expect(fa).toContain('نادیده بگیرید')

    const en = otpMessageBody(brand.nameEn, '123456', 300, 'en')
    expect(en).toContain('123456')
    expect(en).toContain(brand.nameEn)
    expect(en).toContain('5 minutes')
    expect(en).toContain('ignore')
  })

  it('never falls below one minute, even for a sub-minute TTL', () => {
    expect(otpMessageBody('Brand', '000000', 10, 'en')).toContain('1 minutes')
  })

  it('does not leak anything beyond the code and the product', () => {
    const body = otpMessageBody('Brand', '123456', 300, 'en')
    expect(body).not.toContain('+98')
    expect(body.toLowerCase()).not.toContain('password')
    expect(body).not.toContain('token')
  })
})

describe('Kavenegar adapter', () => {
  const config = { apiKey: 'test-api-key', sender: '10004346', brandName: 'Dorehami' }

  function providerWith(
    response: () => Promise<Response>,
    seen: { url?: string; init?: RequestInit | undefined } = {},
  ) {
    return createKavenegarProvider({
      ...config,
      fetchImpl: (async (url: string | URL | Request, init?: RequestInit) => {
        seen.url = String(url)
        seen.init = init
        return response()
      }) as typeof fetch,
    })
  }

  const message = { phone: '+989121234567', code: '123456', ttlSeconds: 300, locale: 'fa' as const }

  it('posts the message as form data and resolves only on vendor status 200', async () => {
    const seen: { url?: string; init?: RequestInit | undefined } = {}
    const provider = providerWith(async () => Response.json({ return: { status: 200 } }), seen)
    await provider.sendOtp(message)

    expect(seen.url).toContain('/test-api-key/sms/send.json')
    expect(seen.init?.method).toBe('POST')
    const body = seen.init?.body as URLSearchParams
    expect(body.get('receptor')).toBe('+989121234567')
    expect(body.get('sender')).toBe('10004346')
    expect(body.get('message')).toContain('123456')
    expect(provider.name).toBe('kavenegar')
  })

  it('treats a non-2xx response as a delivery failure without reading the body', async () => {
    const provider = providerWith(async () => new Response('recipient +989121234567 rejected', { status: 500 }))
    await expect(provider.sendOtp(message)).rejects.toBeInstanceOf(SmsDeliveryError)
    await expect(provider.sendOtp(message)).rejects.toMatchObject({ providerCode: 'http_500' })
  })

  it('treats a 200 with a non-200 vendor status as a delivery failure', async () => {
    const provider = providerWith(async () => Response.json({ return: { status: 418, message: 'blocked' } }))
    await expect(provider.sendOtp(message)).rejects.toMatchObject({ providerCode: 'status_418' })
  })

  it('reports an unparseable or unexpected response as a failure', async () => {
    const invalid = providerWith(async () => new Response('not json', { status: 200 }))
    await expect(invalid.sendOtp(message)).rejects.toMatchObject({ providerCode: 'invalid_response' })

    const unknown = providerWith(async () => Response.json({}))
    await expect(unknown.sendOtp(message)).rejects.toMatchObject({ providerCode: 'unknown_status' })
  })

  it('maps network errors to a delivery failure, never to success', async () => {
    const provider = createKavenegarProvider({
      ...config,
      fetchImpl: (async () => {
        throw new Error('ECONNRESET')
      }) as typeof fetch,
    })
    await expect(provider.sendOtp(message)).rejects.toMatchObject({ providerCode: 'network' })
  })

  it('keeps the code and the API key out of the thrown error', async () => {
    const provider = providerWith(async () => new Response('upstream says no', { status: 503 }))
    try {
      await provider.sendOtp(message)
      expect.unreachable('should have thrown')
    } catch (error) {
      expect(error).toBeInstanceOf(SmsDeliveryError)
      expect((error as Error).message).not.toContain('123456')
      expect((error as Error).message).not.toContain('test-api-key')
    }
  })
})

describe('mock adapter (development/test only)', () => {
  it('records deliveries without exposing them through a client surface', async () => {
    const provider = createMockProvider()
    await provider.sendOtp({ phone: '+989121234567', code: '123456', ttlSeconds: 300, locale: 'fa' })
    expect(provider.deliveries).toHaveLength(1)
    expect(provider.lastFor('+989121234567')?.code).toBe('123456')
    expect(provider.name).toBe('mock')

    provider.reset()
    expect(provider.deliveries).toHaveLength(0)
  })

  it('can be made to fail exactly once, for provider-failure tests', async () => {
    const provider = createMockProvider()
    provider.failNext = 1
    await expect(
      provider.sendOtp({ phone: '+989121234567', code: '123456', ttlSeconds: 300, locale: 'fa' }),
    ).rejects.toBeInstanceOf(SmsDeliveryError)
    await expect(
      provider.sendOtp({ phone: '+989121234567', code: '123456', ttlSeconds: 300, locale: 'fa' }),
    ).resolves.toBeUndefined()
    expect(provider.deliveries).toHaveLength(1)
  })
})
