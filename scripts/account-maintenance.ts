/**
 * Account maintenance: anonymize deletion-pending accounts after the published
 * 30-day window, then sweep expired sessions and rate-limit rows.
 *
 * This is an explicit operational job, not an in-request side effect. Run it from
 * the deployment scheduler (cron/systemd timer/one-shot job) at least daily:
 *
 *   DATABASE_URL=… SESSION_SECRET=… pnpm accounts:maintain
 *
 * A failure exits non-zero so the scheduler can alert. It is idempotent: an
 * account already anonymized no longer matches `deletion_pending`.
 */
import { and, eq, isNotNull, lte } from 'drizzle-orm'
import { closeDatabase, createDatabaseHandle } from '../server/utils/db'
import { getAppConfig } from '../server/utils/config'
import { anonymizeAccount } from '../server/services/auth/profile'
import { sweepSessions } from '../server/services/auth/sessions'
import { sweepRateLimits } from '../server/services/auth/rate-limit'
import { users } from '../db/schema'

const RETENTION_DAYS = 30
const BATCH = 500

async function main(): Promise<void> {
  const config = getAppConfig()
  if (!config.databaseUrl) {
    console.error('DATABASE_URL is not configured')
    process.exit(1)
  }
  const { db } = createDatabaseHandle(config)
  const cutoff = new Date(Date.now() - RETENTION_DAYS * 24 * 60 * 60 * 1000)
  const now = new Date()

  const pending = await db
    .select({ id: users.id })
    .from(users)
    .where(
      and(
        eq(users.status, 'deletion_pending'),
        isNotNull(users.deletionRequestedAt),
        lte(users.deletionRequestedAt, cutoff),
      ),
    )
    .limit(BATCH)

  for (const account of pending) {
    await anonymizeAccount(db, account.id, now)
  }
  const sessions = await sweepSessions(db, now)
  const windows = await sweepRateLimits(db, now)
  console.log(`account maintenance: anonymized=${pending.length} sessions=${sessions} rate_windows=${windows}`)
  await closeDatabase()
}

await main()
