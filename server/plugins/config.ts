/**
 * Startup configuration check.
 *
 * Production: an invalid/missing required variable aborts the boot with the
 * variable NAME and reason (never the value) — a misconfigured container must
 * fail loudly at deploy time, not serve broken traffic (AC-P1 2/6).
 * Development/test: the same validation runs but only warns, so `nuxt dev`
 * works before a database exists.
 */
import { ConfigurationError, getAppConfig } from '../utils/config'
import { getLogger } from '../utils/logger'

export default defineNitroPlugin(() => {
  try {
    const config = getAppConfig()
    const logger = getLogger(config)
    logger.info({ event: 'config.validated', environment: config.environment }, 'configuration validated')
    if (!config.databaseUrl) {
      logger.warn(
        { event: 'config.database_missing' },
        'DATABASE_URL not set: database features and readiness are unavailable',
      )
    }
  } catch (error) {
    if (error instanceof ConfigurationError && error.severity === 'startup') {
      console.error(`[fatal] ${error.message}`)
      process.exit(1)
    }
    throw error
  }
})
