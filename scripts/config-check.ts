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

function expectOk(name: string, env: Record<string, string | undefined>): void {
  try {
    parseConfig(env)
  } catch (error) {
    failures.push(`${name}: expected valid, got ${(error as Error).message}`)
  }
}

function expectFailure(name: string, env: Record<string, string | undefined>, expectedVariable: string): void {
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
})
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
    SMS_PROVIDER: 'mock',
  },
  'SMS_PROVIDER',
)
expectFailure(
  'invalid database url scheme',
  {
    NODE_ENV: 'production',
    APP_BASE_URL: 'https://example.test',
    DATABASE_URL: `mysql://user:${FAKE_PASSWORD}@db/app`,
  },
  'DATABASE_URL',
)

if (failures.length > 0) {
  console.error('Configuration checks failed:')
  for (const failure of failures) console.error(` - ${failure}`)
  process.exit(1)
}
console.log('Configuration checks passed (7 cases).')
