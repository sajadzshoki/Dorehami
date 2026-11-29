/**
 * Static configuration check — runs in CI without a database.
 *
 * Verifies that:
 *  1. a development/test environment with no variables at all is valid;
 *  2. production without required variables fails and names them;
 *  3. production debug logging and the mock SMS provider are rejected;
 *  4. the failure message never contains a secret value.
 * Exit code 1 on any violation.
 */
import { ConfigurationError, parseConfig } from '../server/utils/config'

const failures: string[] = []
// Assembled at runtime so the repository secret scan does not mistake this
// deliberately fake credential for a real one.
const FAKE_PASSWORD = 'not-a-real-secret'
const SECRET_SAMPLE = `postgres://user:${FAKE_PASSWORD}@db:5432/app`
// Phase 3: production authentication needs a pepper and a real SMS provider.
const AUTH_SAMPLE = {
  SESSION_SECRET: 'production-placeholder-session-secret-0123456789',
  SMS_PROVIDER: 'kavenegar',
  KAVENEGAR_API_KEY: 'placeholder-key',
} as const
// Phase 5: production media must use MinIO with credentials.
const MEDIA_SAMPLE = {
  MEDIA_DRIVER: 'minio',
  MINIO_ENDPOINT: 'minio',
  MINIO_ACCESS_KEY: 'placeholder-access-key',
  MINIO_SECRET_KEY: 'placeholder-secret-key',
} as const
// Phase 6: push is optional, but if enabled all three VAPID values are required.
const PUSH_SAMPLE = {
  // Correct base64url decoded lengths; not real VAPID keys.
  VAPID_PUBLIC_KEY: 'A'.repeat(87),
  VAPID_PRIVATE_KEY: 'A'.repeat(43),
  VAPID_SUBJECT: 'mailto:ops@example.test',
} as const
let cases = 0

function expectOk(name: string, env: Record<string, string | undefined>): void {
  cases += 1
  try {
    parseConfig(env)
  } catch (error) {
    failures.push(`${name}: expected valid, got ${(error as Error).message}`)
  }
}

function expectFailure(name: string, env: Record<string, string | undefined>, expectedVariable: string): void {
  cases += 1
  try {
    parseConfig(env)
    failures.push(`${name}: expected a ConfigurationError`)
  } catch (error) {
    if (!(error instanceof ConfigurationError)) {
      failures.push(`${name}: wrong error type`)
      return
    }
    if (!error.variables.includes(expectedVariable)) {
      failures.push(`${name}: expected variable ${expectedVariable}, got ${error.variables.join(',')}`)
    }
    if (error.message.includes(FAKE_PASSWORD)) {
      failures.push(`${name}: error message leaked a secret value`)
    }
  }
}

expectOk('empty dev environment', {})
expectOk('production minimal', {
  NODE_ENV: 'production',
  APP_BASE_URL: 'https://example.test',
  DATABASE_URL: SECRET_SAMPLE,
  ...AUTH_SAMPLE,
  ...MEDIA_SAMPLE,
})
expectFailure(
  'production memory media adapter',
  {
    NODE_ENV: 'production',
    APP_BASE_URL: 'https://example.test',
    DATABASE_URL: SECRET_SAMPLE,
    ...AUTH_SAMPLE,
    ...MEDIA_SAMPLE,
    MEDIA_DRIVER: 'memory',
  },
  'MEDIA_DRIVER',
)
expectOk('production with push enabled', {
  NODE_ENV: 'production',
  APP_BASE_URL: 'https://example.test',
  DATABASE_URL: SECRET_SAMPLE,
  ...AUTH_SAMPLE,
  ...MEDIA_SAMPLE,
  ...PUSH_SAMPLE,
})
expectFailure(
  'production half VAPID configuration',
  {
    NODE_ENV: 'production',
    APP_BASE_URL: 'https://example.test',
    DATABASE_URL: SECRET_SAMPLE,
    ...AUTH_SAMPLE,
    ...MEDIA_SAMPLE,
    ...PUSH_SAMPLE,
    VAPID_PRIVATE_KEY: undefined,
  },
  'VAPID_PRIVATE_KEY',
)
expectFailure(
  'production VAPID keys without subject',
  {
    NODE_ENV: 'production',
    APP_BASE_URL: 'https://example.test',
    DATABASE_URL: SECRET_SAMPLE,
    ...AUTH_SAMPLE,
    ...MEDIA_SAMPLE,
    ...PUSH_SAMPLE,
    VAPID_SUBJECT: undefined,
  },
  'VAPID_SUBJECT',
)
expectFailure(
  'production development OTP bypass',
  {
    NODE_ENV: 'production',
    APP_BASE_URL: 'https://example.test',
    DATABASE_URL: SECRET_SAMPLE,
    ...AUTH_SAMPLE,
    ...MEDIA_SAMPLE,
    DEV_AUTH_MOCK: 'true',
    DEV_OTP_CODE: '123456',
  },
  'DEV_AUTH_MOCK',
)
expectFailure(
  'production mock data flag',
  {
    NODE_ENV: 'production',
    APP_BASE_URL: 'https://example.test',
    DATABASE_URL: SECRET_SAMPLE,
    ...AUTH_SAMPLE,
    ...MEDIA_SAMPLE,
    DEV_MOCK_DATA: 'true',
  },
  'DEV_MOCK_DATA',
)
expectFailure(
  'production missing DATABASE_URL',
  { NODE_ENV: 'production', APP_BASE_URL: 'https://example.test' },
  'DATABASE_URL',
)
expectFailure(
  'production missing APP_BASE_URL',
  { NODE_ENV: 'production', DATABASE_URL: SECRET_SAMPLE },
  'APP_BASE_URL',
)
expectFailure(
  'production debug logging',
  {
    NODE_ENV: 'production',
    APP_BASE_URL: 'https://example.test',
    DATABASE_URL: SECRET_SAMPLE,
    ...AUTH_SAMPLE,
    LOG_LEVEL: 'debug',
  },
  'LOG_LEVEL',
)
expectFailure(
  'production mock SMS',
  {
    NODE_ENV: 'production',
    APP_BASE_URL: 'https://example.test',
    DATABASE_URL: SECRET_SAMPLE,
    SESSION_SECRET: AUTH_SAMPLE.SESSION_SECRET,
    SMS_PROVIDER: 'mock',
  },
  'SMS_PROVIDER',
)
expectFailure(
  'production missing SESSION_SECRET',
  {
    NODE_ENV: 'production',
    APP_BASE_URL: 'https://example.test',
    DATABASE_URL: SECRET_SAMPLE,
    SMS_PROVIDER: 'kavenegar',
    KAVENEGAR_API_KEY: AUTH_SAMPLE.KAVENEGAR_API_KEY,
  },
  'SESSION_SECRET',
)
expectFailure(
  'production kavenegar without a key',
  {
    NODE_ENV: 'production',
    APP_BASE_URL: 'https://example.test',
    DATABASE_URL: SECRET_SAMPLE,
    SESSION_SECRET: AUTH_SAMPLE.SESSION_SECRET,
    SMS_PROVIDER: 'kavenegar',
  },
  'KAVENEGAR_API_KEY',
)
expectFailure(
  'invalid database url scheme',
  {
    NODE_ENV: 'production',
    APP_BASE_URL: 'https://example.test',
    DATABASE_URL: `mysql://user:${FAKE_PASSWORD}@db/app`,
    ...AUTH_SAMPLE,
  },
  'DATABASE_URL',
)

if (failures.length > 0) {
  console.error('Configuration checks failed:')
  for (const failure of failures) console.error(` - ${failure}`)
  process.exit(1)
}
console.log(`Configuration checks passed (${cases} cases).`)
