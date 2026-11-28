/**
 * Migration status: what is recorded vs what is on disk.
 * Exit code 0 = in sync, 1 = pending/unknown, 2 = misconfiguration.
 * Prints names/dates only — never connection details.
 */
import { readMigrationFiles } from 'drizzle-orm/migrator'
import { parseConfig } from '../server/utils/config'
import { closeDatabase, createDatabaseHandle } from '../server/utils/db'

const MIGRATIONS_FOLDER = new URL('../db/migrations', import.meta.url).pathname

async function main(): Promise<number> {
  const config = parseConfig(process.env)
  if (!config.databaseUrl) {
    console.error('DATABASE_URL is required to inspect migration status.')
    return 2
  }
  const { pool } = createDatabaseHandle(config)
  try {
    const exists = await pool.query<{ exists: boolean }>(
      `select to_regclass('drizzle.__drizzle_migrations') is not null as exists`,
    )
    const rows = exists.rows[0]?.exists
      ? (
          await pool.query<{ created_at: string; hash: string }>(
            `select created_at, hash from drizzle.__drizzle_migrations order by created_at`,
          )
        ).rows
      : []
    const files = readMigrationFiles({ migrationsFolder: MIGRATIONS_FOLDER })
    const appliedTimes = new Set(rows.map((row) => Number(row.created_at)))
    const pending = files.filter((file) => !appliedTimes.has(file.folderMillis))
    console.log(
      JSON.stringify(
        {
          recorded: rows.length,
          onDisk: files.length,
          pending: pending.map((file) => file.folderMillis),
          inSync: pending.length === 0,
        },
        null,
        2,
      ),
    )
    return pending.length === 0 ? 0 : 1
  } finally {
    await closeDatabase()
  }
}

main()
  .then((code) => process.exit(code))
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : String(error))
    process.exit(2)
  })
