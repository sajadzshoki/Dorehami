/**
 * E-4 / AC-P1 8 evidence — migration failure drill on a scratch database.
 *
 * Scenario mirrors a real deploy: the app is running version 0 of the schema
 * while a new release applies migration 0001, which fails half-way. What must
 * hold:
 *   - the migration command exits non-zero (deploy halts);
 *   - no partial statements survive (transactional DDL);
 *   - the migration is NOT recorded, so a retry re-runs it cleanly;
 *   - the previously served schema/version is still intact;
 *   - after the fix, the retry applies and is recorded exactly once.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { spawnSync } from 'node:child_process'
import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import pg from 'pg'
import { runMigrations } from '../support/run-migrations'
import { startTestDatabaseServer, type TestDatabaseServer } from '../support/pg-server'

const REPO_MIGRATIONS = new URL('../../db/migrations', import.meta.url).pathname
/** How many migrations the repository ships right now (the drill adds one). */
const REPO_MIGRATION_COUNT = readdirSync(REPO_MIGRATIONS).filter((file) => file.endsWith('.sql')).length

/**
 * A copy of the real migration folder with one extra migration appended.
 *
 * The appended file's number is derived from the journal, so adding a migration
 * to the repository never collides with the drill fixture (the earlier version
 * hardcoded `0001_drill`, which became a duplicate once Phase 3 shipped 0001).
 */
function buildScratchMigrations(extraSql?: string): string {
  const dir = mkdtempSync(join(tmpdir(), 'dorehami-migrations-'))
  cpSync(REPO_MIGRATIONS, dir, { recursive: true })
  const journal = JSON.parse(readFileSync(join(dir, 'meta', '_journal.json'), 'utf8')) as {
    version: string
    dialect: string
    entries: Array<Record<string, unknown>>
  }
  const index = journal.entries.length
  const tag = `${String(index).padStart(4, '0')}_drill`
  journal.entries.push({
    idx: index,
    version: '7',
    when: Number(journal.entries[index - 1]?.when ?? 0) + 1000,
    tag,
    breakpoints: true,
  })
  writeFileSync(join(dir, 'meta', '_journal.json'), JSON.stringify(journal, null, 2))
  writeFileSync(join(dir, `${tag}.sql`), extraSql ?? 'select 1;\n')
  return dir
}

const FAILING_SQL = `-- intentionally failing migration (test fixture only)
CREATE TABLE drill_partial (id integer PRIMARY KEY);
INSERT INTO drill_partial (id) VALUES (1);
INSERT INTO drill_partial (id) VALUES (1); -- unique violation: whole migration must roll back
CREATE TABLE drill_never_created (id integer PRIMARY KEY);
`

const FIXED_SQL = `-- the "fix" after the failed deploy
CREATE TABLE drill_fixed (id integer PRIMARY KEY);
`

async function query(url: string, text: string): Promise<Array<Record<string, unknown>>> {
  const client = new pg.Client({ connectionString: url })
  await client.connect()
  try {
    const result = await client.query(text)
    return result.rows as Array<Record<string, unknown>>
  } finally {
    await client.end()
  }
}

describe('migration failure drill (E-4)', () => {
  let server: TestDatabaseServer | undefined
  let url: string
  let failingDir: string
  let fixedDir: string

  beforeAll(async () => {
    server = await startTestDatabaseServer()
    url = await server.createDatabase('dorehami_drill')
    failingDir = buildScratchMigrations(FAILING_SQL)
    fixedDir = buildScratchMigrations(FIXED_SQL)
  }, 180_000)

  afterAll(async () => {
    await server?.stop()
    for (const dir of [failingDir, fixedDir]) {
      if (dir) rmSync(dir, { recursive: true, force: true })
    }
  }, 60_000)

  function runMigrationsIn(dir: string) {
    const result = spawnSync(process.execPath, ['scripts/db-migrate.mjs'], {
      cwd: new URL('../..', import.meta.url).pathname,
      env: { ...process.env, DATABASE_URL: url, NODE_ENV: 'test', DOREHAMI_MIGRATIONS_DIR: dir },
      encoding: 'utf8',
    })
    return { status: result.status ?? -1, stdout: result.stdout, stderr: result.stderr }
  }

  it('applies the baseline migration to an empty database', () => {
    const run = runMigrations(url)
    expect(run.status).toBe(0)
  })

  it('halts with a non-zero exit when a migration fails', () => {
    const run = runMigrationsIn(failingDir)
    expect(run.status).toBe(1)
    expect(run.stderr).toContain('Migration failed')
  })

  it('rolls the failed migration back completely (no partial DDL)', async () => {
    const tables = await query(url, `select to_regclass('public.drill_partial') as partial`)
    expect(tables[0]?.partial).toBeNull()
  })

  it('does not record the failed migration, so the bookkeeping stays consistent', async () => {
    const rows = await query(url, 'select count(*)::int as count from drizzle.__drizzle_migrations')
    // Every migration in the repository, and nothing for the failed drill file.
    expect(rows[0]?.count).toBe(REPO_MIGRATION_COUNT)
  })

  it('keeps the previously applied schema usable while the deploy is halted', async () => {
    const rows = await query(url, `select value from app_meta where key = 'schema_baseline'`)
    expect(rows[0]?.value).toBe('phase-1-foundation')
  })

  it('applies the fixed migration on retry and records it exactly once', async () => {
    const run = runMigrationsIn(fixedDir)
    expect(run.status).toBe(0)
    const rows = await query(url, 'select count(*)::int as count from drizzle.__drizzle_migrations')
    expect(rows[0]?.count).toBe(REPO_MIGRATION_COUNT + 1)
    const fixed = await query(url, `select to_regclass('public.drill_fixed') as fixed`)
    expect(fixed[0]?.fixed).not.toBeNull()
  })

  it('is idempotent: running again changes nothing', () => {
    const run = runMigrationsIn(fixedDir)
    expect(run.status).toBe(0)
    expect(run.stdout).toContain(`"appliedNow":${REPO_MIGRATION_COUNT + 1}`)
  })
})
