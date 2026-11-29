import { describe, expect, it } from 'vitest'
import { ConfigurationError, parseConfig } from '../../server/utils/config'

const FAKE = 'not-a-real-secret'
const validProduction = {
  NODE_ENV: 'production',
  APP_BASE_URL: 'https://dorehami.example',
  DATABASE_URL: `postgres://app:${FAKE}@db:5432/dorehami`,
  // Phase 3: authentication needs a pepper and a real SMS provider in production.
  SESSION_SECRET: 'production-session-secret-0123456789abcdef',
  SMS_PROVIDER: 'kavenegar',
  KAVENEGAR_API_KEY: 'test-key',
  KAVENEGAR_SENDER: '10004346',
  // Phase 5: production media must use the private MinIO adapter.
  MEDIA_DRIVER: 'minio',
  MINIO_ENDPOINT: 'minio',
  MINIO_ACCESS_KEY: 'production-access-key',
  MINIO_SECRET_KEY: 'production-secret-key',
}
// Assembled values long enough for the schema; not real keys.
const VAPID = {
  // Valid base64url lengths (65-byte public, 32-byte private) without real keys.
  VAPID_PUBLIC_KEY: 'A'.repeat(87),
  VAPID_PRIVATE_KEY: 'A'.repeat(43),
  VAPID_SUBJECT: 'mailto:ops@dorehami.example',
}

describe('environment configuration', () => {
  it('accepts an empty development environment (no database yet)', () => {
    const config = parseConfig({})
    expect(config.environment).toBe('development')
    expect(config.databaseUrl).toBeUndefined()
    expect(config.databaseSsl).toBe(false)
  })

  it('parses a complete production environment', () => {
    const config = parseConfig({ ...validProduction, DATABASE_SSL: 'true', DATABASE_POOL_MAX: '25' })
    expect(config.databaseSsl).toBe(true)
    expect(config.databasePoolMax).toBe(25)
    expect(config.logLevel).toBe('info')
  })

  it('does not trust proxy headers unless explicitly enabled', () => {
    expect(parseConfig({}).trustProxyHeaders).toBe(false)
    expect(parseConfig({ TRUST_PROXY_HEADERS: 'true' }).trustProxyHeaders).toBe(true)
  })

  it('returns a frozen object (config cannot be mutated at runtime)', () => {
    expect(Object.isFrozen(parseConfig({}))).toBe(true)
  })

  it('fails production without DATABASE_URL and names the variable', () => {
    try {
      parseConfig({ NODE_ENV: 'production', APP_BASE_URL: 'https://dorehami.example' })
      expect.unreachable('should have thrown')
    } catch (error) {
      expect(error).toBeInstanceOf(ConfigurationError)
      const configError = error as ConfigurationError
      expect(configError.variables).toContain('DATABASE_URL')
      expect(configError.severity).toBe('startup')
    }
  })

  it('fails production without APP_BASE_URL', () => {
    try {
      parseConfig({ ...validProduction, APP_BASE_URL: undefined })
      expect.unreachable('should have thrown')
    } catch (error) {
      expect((error as ConfigurationError).variables).toContain('APP_BASE_URL')
    }
  })

  it('rejects non-postgres connection strings without echoing them', () => {
    try {
      parseConfig({ ...validProduction, DATABASE_URL: `mysql://app:${FAKE}@db/dorehami` })
      expect.unreachable('should have thrown')
    } catch (error) {
      expect((error as Error).message).not.toContain(FAKE)
    }
  })

  it('rejects the in-memory media adapter and missing MinIO credentials in production', () => {
    expect(() => parseConfig({ ...validProduction, MEDIA_DRIVER: 'memory' })).toThrow(ConfigurationError)
    expect(() => parseConfig({ ...validProduction, MINIO_ENDPOINT: undefined })).toThrow(ConfigurationError)
  })

  it('rejects debug logging and the mock SMS provider in production', () => {
    expect(() => parseConfig({ ...validProduction, LOG_LEVEL: 'debug' })).toThrow(ConfigurationError)
    expect(() => parseConfig({ ...validProduction, SMS_PROVIDER: 'mock' })).toThrow(ConfigurationError)
  })

  it('enables the development OTP only with the explicit development flags', () => {
    const development = parseConfig({
      NODE_ENV: 'development',
      SMS_PROVIDER: 'mock',
      DEV_AUTH_MOCK: 'true',
      DEV_OTP_CODE: '123456',
    })
    expect(development.devOtpEnabled).toBe(true)
    expect(development.devOtpCode).toBe('123456')

    // Explicit opt-in and mock provider are both required; a code alone is not
    // enough, and the test environment never enables the bypass.
    expect(() => parseConfig({ NODE_ENV: 'development', SMS_PROVIDER: 'mock', DEV_OTP_CODE: '123456' })).toThrow(
      ConfigurationError,
    )
    expect(() =>
      parseConfig({ NODE_ENV: 'test', SMS_PROVIDER: 'mock', DEV_AUTH_MOCK: 'true', DEV_OTP_CODE: '123456' }),
    ).toThrow(ConfigurationError)
    expect(() =>
      parseConfig({
        NODE_ENV: 'development',
        SMS_PROVIDER: 'kavenegar',
        DEV_AUTH_MOCK: 'true',
        DEV_OTP_CODE: '123456',
      }),
    ).toThrow(ConfigurationError)
  })

  it('rejects development authentication and mock data in production', () => {
    for (const env of [
      { DEV_AUTH_MOCK: 'true', DEV_OTP_CODE: '123456', SMS_PROVIDER: 'mock' },
      { DEV_OTP_CODE: '123456' },
      { DEV_MOCK_DATA: 'true' },
    ]) {
      expect(() => parseConfig({ ...validProduction, ...env })).toThrow(ConfigurationError)
    }
    const config = parseConfig({ ...validProduction })
    expect(config.devOtpEnabled).toBe(false)
    expect(config.devOtpCode).toBeUndefined()
    expect(config.devMockData).toBe(false)
  })

  it('rejects malformed development OTP codes', () => {
    expect(() =>
      parseConfig({ NODE_ENV: 'development', SMS_PROVIDER: 'mock', DEV_AUTH_MOCK: 'true', DEV_OTP_CODE: '12ab' }),
    ).toThrow(ConfigurationError)
  })

  it('allows mock provider and debug logging outside production', () => {
    const config = parseConfig({ NODE_ENV: 'test', SMS_PROVIDER: 'mock', LOG_LEVEL: 'debug' })
    expect(config.smsProvider).toBe('mock')
    expect(config.logLevel).toBe('debug')
    expect(() => parseConfig({ NODE_ENV: 'test', LOG_LEVEL: 'debug' })).not.toThrow()
  })

  it('rejects out-of-range pool sizes', () => {
    expect(() => parseConfig({ DATABASE_POOL_MAX: '0' })).toThrow(ConfigurationError)
    expect(() => parseConfig({ DATABASE_POOL_MAX: '101' })).toThrow(ConfigurationError)
  })

  it('treats push as disabled unless all three VAPID values are present', () => {
    expect(parseConfig({}).pushEnabled).toBe(false)
    expect(
      parseConfig({ VAPID_PUBLIC_KEY: undefined, VAPID_PRIVATE_KEY: undefined, VAPID_SUBJECT: undefined }).pushEnabled,
    ).toBe(false)
    expect(parseConfig(VAPID).pushEnabled).toBe(true)
    expect(parseConfig(VAPID).vapidPublicKey).toBe(VAPID.VAPID_PUBLIC_KEY)
  })

  it('rejects half a VAPID configuration and a missing subject', () => {
    expect(() => parseConfig({ ...VAPID, VAPID_PRIVATE_KEY: undefined })).toThrow(ConfigurationError)
    try {
      parseConfig({ ...VAPID, VAPID_PRIVATE_KEY: undefined })
    } catch (error) {
      expect((error as ConfigurationError).variables).toContain('VAPID_PRIVATE_KEY')
    }
    expect(() => parseConfig({ ...VAPID, VAPID_SUBJECT: undefined })).toThrow(ConfigurationError)
    expect(parseConfig({ ...VAPID, VAPID_SUBJECT: 'https://dorehami.example' }).pushEnabled).toBe(true)
    expect(() => parseConfig({ ...VAPID, VAPID_SUBJECT: 'ops@dorehami.example' })).toThrow(ConfigurationError)
    expect(() => parseConfig({ ...VAPID, VAPID_PUBLIC_KEY: 'B'.repeat(88) })).toThrow(ConfigurationError)
    expect(() => parseConfig({ ...VAPID, VAPID_PRIVATE_KEY: 'B'.repeat(44) })).toThrow(ConfigurationError)
  })

  it('accepts a complete production environment with push enabled', () => {
    expect(parseConfig({ ...validProduction, ...VAPID }).pushEnabled).toBe(true)
  })

  it('marks configuration errors as runtime (non-fatal) outside production', () => {
    try {
      parseConfig({ DATABASE_POOL_MAX: 'nope' })
    } catch (error) {
      expect((error as ConfigurationError).severity).toBe('runtime')
    }
  })
})
