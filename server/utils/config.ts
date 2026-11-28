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
    /** Dev/test convenience only: a mock SMS provider must never be selected in production. */
    SMS_PROVIDER: z.enum(['mock', 'kavenegar']).optional(),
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
  smsProvider: 'mock' | 'kavenegar' | undefined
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
    smsProvider: parsed.SMS_PROVIDER,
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
