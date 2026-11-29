/**
 * Environment configuration — the single validated boundary for process.env.
 *
 * Rules (Phase 1 acceptance, AC-P1 2 and 6):
 *  - No other file may read `process.env` for application settings.
 *  - Production boot fails fast when a required value is missing or invalid; the
 *    error names the variable and never prints its value.
 *  - Production rejects development-only providers (mock SMS, ...) — none exist
 *    in Phase 1, but the guard is here so Phase 3 cannot regress it.
 *  - Parsed values are frozen and contain no secrets in `publicConfig`.
 */
import { z } from 'zod'

export const APP_ENVIRONMENTS = ['development', 'test', 'production'] as const
export type AppEnvironment = (typeof APP_ENVIRONMENTS)[number]

const booleanish = z.enum(['true', 'false'])

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    APP_BASE_URL: z.url().optional(),
    DATABASE_URL: z
      .string()
      .min(1)
      .refine((value) => value.startsWith('postgres://') || value.startsWith('postgresql://'), {
        message: 'must be a postgres:// or postgresql:// connection string',
      })
      .optional(),
    DATABASE_SSL: booleanish.default('false'),
    DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(100).default(10),
    /** Path to a PEM CA bundle; required when DATABASE_SSL is true for a private CA. */
    DATABASE_SSL_CA_PATH: z.string().min(1).optional(),
    LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
    /**
     * Honour `x-forwarded-for` for rate-limit keys. Off by default: a directly
     * reachable app must not let a caller choose its own limiter identity. Set
     * to `true` only behind a proxy that overwrites the header.
     */
    TRUST_PROXY_HEADERS: booleanish.default('false'),

    // ---- auth (Phase 3) ---------------------------------------------------
    /**
     * Server pepper for OTP codes, session tokens and IP hashes (ADR-0005).
     * Required in production; in development/test a missing value disables the
     * auth surface with an honest `SERVICE_UNAVAILABLE` instead of inventing a
     * secret. Never derived from another value.
     */
    SESSION_SECRET: z.string().min(32, 'must be at least 32 characters').optional(),
    /** `mock` is dev/test only and is rejected in production (T-22). */
    SMS_PROVIDER: z.enum(['mock', 'kavenegar']).optional(),
    KAVENEGAR_API_KEY: z.string().min(1).optional(),
    KAVENEGAR_SENDER: z.string().min(1).optional(),
    /** Policy knobs; defaults are the SECURITY-BASELINE §2 values. */
    OTP_TTL_SECONDS: z.coerce.number().int().min(60).max(900).default(300),
    OTP_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(10).default(5),
    OTP_RESEND_COOLDOWN_SECONDS: z.coerce.number().int().min(0).max(600).default(60),
    /** Requests per phone and per IP within the rate window. */
    OTP_MAX_PER_PHONE_PER_HOUR: z.coerce.number().int().min(1).max(50).default(5),
    OTP_MAX_PER_IP_PER_HOUR: z.coerce.number().int().min(1).max(500).default(20),
    RATE_LIMIT_WINDOW_SECONDS: z.coerce.number().int().min(60).max(86_400).default(3600),
    /** Session lifetimes (SECURITY-BASELINE §3). */
    SESSION_IDLE_DAYS: z.coerce.number().int().min(1).max(365).default(30),
    SESSION_ABSOLUTE_DAYS: z.coerce.number().int().min(1).max(365).default(90),

    // ---- development-only seams (Phase 10) --------------------------------
    /**
     * Explicit opt-in for the local OTP bypass. It is only honoured when the
     * process is in `development`, the SMS provider is the mock adapter, and a
     * `DEV_OTP_CODE` is set. Production refuses to boot with any of these set.
     *
     * `DEV_MOCK_DATA` only exposes the development-data hint and is consumed by
     * `pnpm dev:mock`; it never changes production API behaviour.
     */
    DEV_AUTH_MOCK: booleanish.default('false'),
    DEV_OTP_CODE: z
      .string()
      .regex(/^\d{6}$/, 'must be exactly six digits')
      .optional(),
    DEV_MOCK_DATA: booleanish.default('false'),
    /** Optional local number to prefill in the development hint (not a secret). */
    DEV_DEMO_PHONE: z.string().min(6).max(32).optional(),

    // ---- media (Phase 5, ADR-0011) -----------------------------------------
    /**
     * `minio` is the production adapter; `memory` exists only so unit/integration
     * tests and a machine without MinIO can exercise validation and authorization.
     * Production rejects `memory` below.
     */
    MEDIA_DRIVER: z.enum(['minio', 'memory']).optional(),
    MINIO_ENDPOINT: z.string().min(1).optional(),
    MINIO_PORT: z.coerce.number().int().min(1).max(65_535).default(9000),
    MINIO_USE_SSL: booleanish.default('false'),
    MINIO_ACCESS_KEY: z.string().min(1).optional(),
    MINIO_SECRET_KEY: z.string().min(1).optional(),
    MINIO_BUCKET: z.string().min(1).max(63).default('dorehami-media'),
    MEDIA_MAX_BYTES: z.coerce
      .number()
      .int()
      .min(1024)
      .max(20 * 1024 * 1024)
      .default(5 * 1024 * 1024),
    MEDIA_SIGNED_URL_TTL_SECONDS: z.coerce.number().int().min(60).max(900).default(900),

    // ---- notifications and web push (Phase 6, ADR-0014/0015) ----------------
    /**
     * VAPID identifies this application to browser push services. All three are
     * optional: with no keys, push is disabled (in-app notifications still work).
     * A half-configured set is an operator mistake and fails validation.
     */
    VAPID_PUBLIC_KEY: z
      .string()
      .min(80)
      .max(120)
      .refine((value) => Buffer.from(value, 'base64url').length === 65, {
        message: 'must be a base64url-encoded 65-byte VAPID public key',
      })
      .optional(),
    VAPID_PRIVATE_KEY: z
      .string()
      .min(40)
      .max(80)
      .refine((value) => Buffer.from(value, 'base64url').length === 32, {
        message: 'must be a base64url-encoded 32-byte VAPID private key',
      })
      .optional(),
    VAPID_SUBJECT: z
      .string()
      .min(1)
      .max(200)
      .refine((value) => value.startsWith('mailto:') || value.startsWith('https://'), {
        message: 'must be a mailto: or https:// URL',
      })
      .optional(),
    PUSH_DISPATCH_INTERVAL_SECONDS: z.coerce.number().int().min(5).max(300).default(30),
    PUSH_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(10).default(3),
    PUSH_TTL_SECONDS: z.coerce.number().int().min(60).max(86_400).default(3600),
  })
  .superRefine((value, ctx) => {
    if (value.NODE_ENV === 'production') {
      if (!value.APP_BASE_URL) {
        ctx.addIssue({ code: 'custom', path: ['APP_BASE_URL'], message: 'is required in production' })
      }
      if (!value.DATABASE_URL) {
        ctx.addIssue({ code: 'custom', path: ['DATABASE_URL'], message: 'is required in production' })
      }
      if (value.LOG_LEVEL === 'debug') {
        ctx.addIssue({ code: 'custom', path: ['LOG_LEVEL'], message: 'debug logging is not allowed in production' })
      }
      if (value.SMS_PROVIDER === 'mock') {
        ctx.addIssue({
          code: 'custom',
          path: ['SMS_PROVIDER'],
          message: 'the mock SMS provider is not allowed in production',
        })
      }
      // Authentication cannot work without a real provider and a pepper. Both are
      // named (never printed) so the operator knows exactly what to supply.
      if (!value.SESSION_SECRET) {
        ctx.addIssue({ code: 'custom', path: ['SESSION_SECRET'], message: 'is required in production' })
      }
      if (!value.SMS_PROVIDER) {
        ctx.addIssue({ code: 'custom', path: ['SMS_PROVIDER'], message: 'is required in production' })
      }
      if (value.SMS_PROVIDER === 'kavenegar' && !value.KAVENEGAR_API_KEY) {
        ctx.addIssue({
          code: 'custom',
          path: ['KAVENEGAR_API_KEY'],
          message: 'is required when SMS_PROVIDER=kavenegar',
        })
      }
      if ((value.MEDIA_DRIVER ?? 'minio') !== 'minio') {
        ctx.addIssue({
          code: 'custom',
          path: ['MEDIA_DRIVER'],
          message: 'the memory media adapter is not allowed in production',
        })
      }
      for (const key of ['MINIO_ENDPOINT', 'MINIO_ACCESS_KEY', 'MINIO_SECRET_KEY'] as const) {
        if (!value[key]) {
          ctx.addIssue({ code: 'custom', path: [key], message: 'is required in production' })
        }
      }
      if (value.SESSION_IDLE_DAYS > value.SESSION_ABSOLUTE_DAYS) {
        ctx.addIssue({
          code: 'custom',
          path: ['SESSION_IDLE_DAYS'],
          message: 'must not exceed SESSION_ABSOLUTE_DAYS',
        })
      }
      // A production process must never carry a development bypass, even if a
      // deploy template accidentally copies a local `.env`.
      for (const key of ['DEV_AUTH_MOCK', 'DEV_OTP_CODE', 'DEV_MOCK_DATA'] as const) {
        const enabled = key === 'DEV_OTP_CODE' ? Boolean(value[key]) : value[key] === 'true'
        if (enabled) {
          ctx.addIssue({
            code: 'custom',
            path: [key],
            message: 'is not allowed in production',
          })
        }
      }
    }

    // Development-only seams are explicit and fail closed elsewhere.
    const devAuthMock = value.DEV_AUTH_MOCK === 'true'
    const devMockData = value.DEV_MOCK_DATA === 'true'
    if ((devAuthMock || devMockData) && value.NODE_ENV !== 'development') {
      ctx.addIssue({
        code: 'custom',
        path: [devAuthMock ? 'DEV_AUTH_MOCK' : 'DEV_MOCK_DATA'],
        message: 'is only allowed when NODE_ENV=development',
      })
    }
    if (devAuthMock && !value.DEV_OTP_CODE) {
      ctx.addIssue({
        code: 'custom',
        path: ['DEV_OTP_CODE'],
        message: 'is required when DEV_AUTH_MOCK=true',
      })
    }
    if (value.DEV_OTP_CODE && !devAuthMock) {
      ctx.addIssue({
        code: 'custom',
        path: ['DEV_AUTH_MOCK'],
        message: 'must be true when DEV_OTP_CODE is set',
      })
    }
    if (devAuthMock && value.SMS_PROVIDER !== 'mock') {
      ctx.addIssue({
        code: 'custom',
        path: ['SMS_PROVIDER'],
        message: 'must be mock when DEV_AUTH_MOCK=true',
      })
    }
    // Push is optional, but half a VAPID configuration is never valid.
    if (Boolean(value.VAPID_PUBLIC_KEY) !== Boolean(value.VAPID_PRIVATE_KEY)) {
      ctx.addIssue({
        code: 'custom',
        path: [value.VAPID_PUBLIC_KEY ? 'VAPID_PRIVATE_KEY' : 'VAPID_PUBLIC_KEY'],
        message: 'must be set together with the other VAPID key',
      })
    }
    if ((value.VAPID_PUBLIC_KEY || value.VAPID_PRIVATE_KEY) && !value.VAPID_SUBJECT) {
      ctx.addIssue({
        code: 'custom',
        path: ['VAPID_SUBJECT'],
        message: 'is required when VAPID keys are configured',
      })
    }
  })

export type AppConfig = Readonly<{
  environment: AppEnvironment
  appBaseUrl: string | undefined
  databaseUrl: string | undefined
  databaseSsl: boolean
  databasePoolMax: number
  databaseSslCaPath: string | undefined
  logLevel: 'debug' | 'info' | 'warn' | 'error'
  trustProxyHeaders: boolean
  sessionSecret: string | undefined
  smsProvider: 'mock' | 'kavenegar' | undefined
  kavenegarApiKey: string | undefined
  kavenegarSender: string | undefined
  otpTtlSeconds: number
  otpMaxAttempts: number
  otpResendCooldownSeconds: number
  otpMaxPerPhonePerHour: number
  otpMaxPerIpPerHour: number
  rateLimitWindowSeconds: number
  sessionIdleDays: number
  sessionAbsoluteDays: number
  devAuthMock: boolean
  devOtpCode: string | undefined
  /** True only in development + explicit flag + mock SMS + a configured code. */
  devOtpEnabled: boolean
  devMockData: boolean
  devDemoPhone: string | undefined
  mediaDriver: 'minio' | 'memory'
  minioEndpoint: string | undefined
  minioPort: number
  minioUseSsl: boolean
  minioAccessKey: string | undefined
  minioSecretKey: string | undefined
  minioBucket: string
  mediaMaxBytes: number
  mediaSignedUrlTtlSeconds: number
  vapidPublicKey: string | undefined
  vapidPrivateKey: string | undefined
  vapidSubject: string | undefined
  pushEnabled: boolean
  pushDispatchIntervalSeconds: number
  pushMaxAttempts: number
  pushTtlSeconds: number
}>

export class ConfigurationError extends Error {
  readonly variables: string[]
  /**
   * `startup` when the process cannot serve traffic at all (production, missing
   * required value) — the server plugin exits. `runtime` when a single feature
   * is unavailable and the server must stay up (e.g. dev without DATABASE_URL).
   */
  readonly severity: 'startup' | 'runtime'
  constructor(variables: string[], details: string, severity: 'startup' | 'runtime' = 'runtime') {
    super(`Invalid environment configuration: ${details}`)
    this.name = 'ConfigurationError'
    this.variables = variables
    this.severity = severity
  }
}

/**
 * Parse and validate an environment bag. Exported for tests and for the
 * config-check script; the app itself goes through `getAppConfig()`.
 */
export function parseConfig(source: Record<string, string | undefined>): AppConfig {
  const result = envSchema.safeParse(source)
  if (!result.success) {
    const issues = result.error.issues
    const variables = [...new Set(issues.map((issue) => String(issue.path[0] ?? 'unknown')))]
    // Only names and reasons are reported — never values.
    const details = issues.map((issue) => `${issue.path.join('.') || 'config'} ${issue.message}`).join('; ')
    const severity = source.NODE_ENV === 'production' ? 'startup' : 'runtime'
    throw new ConfigurationError(variables, details, severity)
  }
  const parsed = result.data
  return Object.freeze({
    environment: parsed.NODE_ENV,
    appBaseUrl: parsed.APP_BASE_URL,
    databaseUrl: parsed.DATABASE_URL,
    databaseSsl: parsed.DATABASE_SSL === 'true',
    databasePoolMax: parsed.DATABASE_POOL_MAX,
    databaseSslCaPath: parsed.DATABASE_SSL_CA_PATH,
    logLevel: parsed.LOG_LEVEL,
    trustProxyHeaders: parsed.TRUST_PROXY_HEADERS === 'true',
    sessionSecret: parsed.SESSION_SECRET,
    smsProvider: parsed.SMS_PROVIDER,
    kavenegarApiKey: parsed.KAVENEGAR_API_KEY,
    kavenegarSender: parsed.KAVENEGAR_SENDER,
    otpTtlSeconds: parsed.OTP_TTL_SECONDS,
    otpMaxAttempts: parsed.OTP_MAX_ATTEMPTS,
    otpResendCooldownSeconds: parsed.OTP_RESEND_COOLDOWN_SECONDS,
    otpMaxPerPhonePerHour: parsed.OTP_MAX_PER_PHONE_PER_HOUR,
    otpMaxPerIpPerHour: parsed.OTP_MAX_PER_IP_PER_HOUR,
    rateLimitWindowSeconds: parsed.RATE_LIMIT_WINDOW_SECONDS,
    sessionIdleDays: parsed.SESSION_IDLE_DAYS,
    sessionAbsoluteDays: parsed.SESSION_ABSOLUTE_DAYS,
    devAuthMock: parsed.DEV_AUTH_MOCK === 'true',
    devOtpCode: parsed.DEV_OTP_CODE,
    devOtpEnabled:
      parsed.NODE_ENV === 'development' &&
      parsed.DEV_AUTH_MOCK === 'true' &&
      parsed.SMS_PROVIDER === 'mock' &&
      Boolean(parsed.DEV_OTP_CODE),
    devMockData: parsed.NODE_ENV === 'development' && parsed.DEV_MOCK_DATA === 'true',
    devDemoPhone: parsed.DEV_DEMO_PHONE,
    mediaDriver: parsed.MEDIA_DRIVER ?? (parsed.NODE_ENV === 'production' ? 'minio' : 'memory'),
    minioEndpoint: parsed.MINIO_ENDPOINT,
    minioPort: parsed.MINIO_PORT,
    minioUseSsl: parsed.MINIO_USE_SSL === 'true',
    minioAccessKey: parsed.MINIO_ACCESS_KEY,
    minioSecretKey: parsed.MINIO_SECRET_KEY,
    minioBucket: parsed.MINIO_BUCKET,
    mediaMaxBytes: parsed.MEDIA_MAX_BYTES,
    mediaSignedUrlTtlSeconds: parsed.MEDIA_SIGNED_URL_TTL_SECONDS,
    vapidPublicKey: parsed.VAPID_PUBLIC_KEY,
    vapidPrivateKey: parsed.VAPID_PRIVATE_KEY,
    vapidSubject: parsed.VAPID_SUBJECT,
    pushEnabled: Boolean(parsed.VAPID_PUBLIC_KEY && parsed.VAPID_PRIVATE_KEY && parsed.VAPID_SUBJECT),
    pushDispatchIntervalSeconds: parsed.PUSH_DISPATCH_INTERVAL_SECONDS,
    pushMaxAttempts: parsed.PUSH_MAX_ATTEMPTS,
    pushTtlSeconds: parsed.PUSH_TTL_SECONDS,
  })
}

let cached: AppConfig | undefined

/** Validated config for the current process; throws `ConfigurationError` if invalid. */
export function getAppConfig(): AppConfig {
  cached ??= parseConfig(process.env)
  return cached
}

/** Reset the cache — tests only. */
export function resetConfigCache(): void {
  cached = undefined
}
/** True when running tests. */
export function isTestEnvironment(config: AppConfig = getAppConfig()): boolean {
  return config.environment === 'test'
}
