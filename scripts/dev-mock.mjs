#!/usr/bin/env node
/**
 * Local development with the mock seams enabled.
 *
 *   pnpm dev:mock
 *
 * Sets the development-only flags, applies migrations and the idempotent sample
 * seed to the database named by DATABASE_URL, then starts `nuxt dev`. The seed
 * refuses to run when NODE_ENV=production. Nothing here is used by a production
 * process: `server/utils/config.ts` rejects the same flags at production boot.
 */
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'

// `nuxt dev` loads `.env`; this script starts before Nuxt, so read the same file
// for DATABASE_URL only. Values already exported win.
if (!process.env.DATABASE_URL && existsSync('.env')) {
  for (const line of readFileSync('.env', 'utf8').split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/)
    if (!match) continue
    const [, key, raw] = match
    if (key !== 'DATABASE_URL' || !raw) continue
    process.env.DATABASE_URL = raw.replace(/^['"]|['"]$/g, '')
  }
}

const env = {
  ...process.env,
  NODE_ENV: 'development',
  SMS_PROVIDER: 'mock',
  DEV_AUTH_MOCK: 'true',
  DEV_OTP_CODE: process.env.DEV_OTP_CODE || '123456',
  DEV_MOCK_DATA: 'true',
  DEV_DEMO_PHONE: process.env.DEV_DEMO_PHONE || '09120000001',
}

if (!env.DATABASE_URL) {
  console.error('dev:mock: DATABASE_URL is required (copy .env.example to .env and start PostgreSQL)')
  process.exit(1)
}

console.log('dev:mock: applying migrations to the LOCAL database')
const migrate = spawnSync(process.execPath, ['scripts/db-migrate.mjs'], { stdio: 'inherit', env })
if (migrate.status !== 0) process.exit(migrate.status ?? 1)

console.log('dev:mock: seeding the deterministic sample catalogue (idempotent)')
const seed = spawnSync(process.execPath, ['scripts/seed-dev.mjs'], { stdio: 'inherit', env })
if (seed.status !== 0) process.exit(seed.status ?? 1)

console.log(`
dev:mock ready
  OTP code: ${env.DEV_OTP_CODE}
  demo number: ${env.DEV_DEMO_PHONE}
  login: http://localhost:3000/fa/login
  mock data is in the local PostgreSQL database only; production flags are rejected at boot.
`)

const dev = spawnSync('pnpm', ['exec', 'nuxi', 'dev'], { stdio: 'inherit', env })
process.exit(dev.status ?? 1)
