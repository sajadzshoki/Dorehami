/**
 * Backup/restore drill against a disposable PostgreSQL 18 cluster.
 *
 * It exercises the *scripts* that production uses (`db-backup.sh`,
 * `db-restore.sh`) rather than a reimplementation: dump → checksum → restore
 * into a second database → compare a marker row and migration bookkeeping →
 * reject a tampered dump. The cluster is deleted at the end.
 *
 * This does NOT test a production backup destination, encryption key custody,
 * MinIO media replication or a container volume. Those remain deployment tasks.
 */
import { execFileSync } from 'node:child_process'
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import pg from 'pg'
import { ensurePostgresBinaries, postgresBin } from '../tests/support/ensure-postgres'
import { startTestDatabaseServer } from '../tests/support/pg-server'

const ROOT = new URL('..', import.meta.url).pathname.replace(/\/$/, '')
const results: Array<{ name: string; ok: boolean; detail: string }> = []

function record(name: string, ok: boolean, detail = ''): void {
  results.push({ name, ok, detail })
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`)
}

function run(command: string, args: string[], env: NodeJS.ProcessEnv): string {
  return execFileSync(command, args, { cwd: ROOT, env: { ...process.env, ...env }, encoding: 'utf8' })
}

async function query(url: string, sql: string): Promise<string> {
  const client = new pg.Client({ connectionString: url })
  await client.connect()
  try {
    const result = await client.query<Record<string, string>>(sql)
    const row = result.rows[0]
    return row ? (Object.values(row)[0] ?? '') : ''
  } finally {
    await client.end()
  }
}

await ensurePostgresBinaries()
const bin = (name: Parameters<typeof postgresBin>[0]): string => postgresBin(name)
const server = await startTestDatabaseServer()
const backupDir = mkdtempSync(join(tmpdir(), 'dorehami-backup-drill-'))

try {
  const sourceUrl = await server.createDatabase('backup_drill')
  const restoreUrl = await server.createDatabase('restore_drill')

  run(process.execPath, ['scripts/db-migrate.mjs'], { DATABASE_URL: sourceUrl })
  record('migrations apply to a fresh database', true)

  const source = new pg.Client({ connectionString: sourceUrl })
  await source.connect()
  await source.query(`insert into system_settings (key, value) values ('drill_marker', $1::jsonb)`, [
    JSON.stringify('kept'),
  ])
  await source.end()

  const backupOutput = run('./scripts/db-backup.sh', [], {
    DATABASE_URL: sourceUrl,
    BACKUP_DIR: backupDir,
    BACKUP_RETENTION_DAYS: '0',
    PG_DUMP: bin('pg_dump'),
    PG_RESTORE: bin('pg_restore'),
  })
  const dumpName = backupOutput.match(/wrote (\/\S+\.dump)/)?.[1]
  record('db-backup.sh writes a custom-format dump with checksum', Boolean(dumpName), dumpName ?? 'not found')
  if (!dumpName) throw new Error('backup script did not report a dump path')

  const checksum = `${dumpName}.sha256`
  record('checksum file exists', readFileSync(checksum, 'utf8').trim().length > 0)

  const restoreOutput = run('./scripts/db-restore.sh', [dumpName], {
    DATABASE_URL: restoreUrl,
    RESTORE_CONFIRM: 'restore',
    PG_RESTORE: bin('pg_restore'),
    PSQL: bin('psql'),
  })
  record('db-restore.sh verifies the checksum and restores', /restore committed/.test(restoreOutput))

  const marker = await query(restoreUrl, `select value from system_settings where key = 'drill_marker'`)
  record('restored row is identical', marker === 'kept', marker)
  const migrations = await query(restoreUrl, 'select count(*) from drizzle.__drizzle_migrations')
  record('migration bookkeeping survives', Number(migrations) === 6, `${migrations} migrations`)

  const schemaObjects = await query(
    restoreUrl,
    `select count(*) from information_schema.tables where table_schema in ('public', 'drizzle')`,
  )
  record('restored schema is non-empty', Number(schemaObjects) > 20, `${schemaObjects} tables`)

  const tampered = `${backupDir}/tampered.dump`
  cpSync(dumpName, tampered)
  writeFileSync(tampered, 'x', { flag: 'a' })
  cpSync(checksum, `${tampered}.sha256`)
  let rejected = false
  try {
    run('./scripts/db-restore.sh', [tampered], {
      DATABASE_URL: restoreUrl,
      RESTORE_CONFIRM: 'restore',
      PG_RESTORE: bin('pg_restore'),
      PSQL: bin('psql'),
    })
  } catch {
    rejected = true
  }
  record('tampered dump is rejected before pg_restore', rejected)
} finally {
  await server.stop()
  rmSync(backupDir, { recursive: true, force: true })
}

const failed = results.filter((result) => !result.ok)
console.log(JSON.stringify({ checks: results.length, failed: failed.length }, null, 2))
process.exit(failed.length === 0 ? 0 : 1)
