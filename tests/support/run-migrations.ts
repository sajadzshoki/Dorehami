/**
 * Runs the real migration command as a child process, exactly as the deploy
 * does (`pnpm db:migrate` → `node --import tsx scripts/db-migrate.ts`), so the
 * integration tests exercise the production code path and its exit codes.
 */
import { spawnSync } from 'node:child_process'

export interface MigrationRun {
  status: number
  stdout: string
  stderr: string
}

export function runMigrations(databaseUrl: string, args: string[] = []): MigrationRun {
  const result = spawnSync(process.execPath, ['scripts/db-migrate.mjs', ...args], {
    cwd: new URL('../..', import.meta.url).pathname,
    env: { ...process.env, DATABASE_URL: databaseUrl, NODE_ENV: 'test' },
    encoding: 'utf8',
  })
  return { status: result.status ?? -1, stdout: result.stdout, stderr: result.stderr }
}
