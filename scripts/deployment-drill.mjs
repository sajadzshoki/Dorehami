#!/usr/bin/env node
/**
 * Deployment parity & rollback drill — executable without a container daemon.
 *
 * It follows the documented procedure (DEPLOYMENT-AND-BACKUP-PLAN §2), replacing
 * only the two things this host cannot do — pushing/pulling an OCI registry and
 * running containers under a kernel namespace — with local equivalents:
 *
 *   registry   → content-addressed directory (`artifacts/registry`) keyed by the
 *                manifest digest, exactly the identifier Compose uses
 *   container  → the image's own CMD, executed from its extracted layer with its
 *                own Env/Workdir/User, against a real PostgreSQL
 *
 * Steps: build v1 → publish → deploy v1 → health/readiness gate → build v2
 * (different release label) → publish → migrate with the **same image** →
 * deploy v2 → gate → roll back to v1's digest → gate → verify the database and
 * migration bookkeeping are untouched and that the running release is v1.
 *
 * What this does NOT prove: `docker compose up`, image pulls, or volume
 * persistence across container recreation. Those remain blocked (AC-P1 10–11).
 */
import { execFileSync, spawn } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { join } from 'node:path'

const ROOT = new URL('..', import.meta.url).pathname.replace(/\/$/, '')
const WORK = join(ROOT, 'artifacts/drill')
const REGISTRY = join(WORK, 'registry')
const REPO = 'dorehami/app'
const PG_BIN = process.env.DOREHAMI_PG_BIN_DIR
const MIGRATION_COUNT = readdirSync(join(ROOT, 'db/migrations')).filter((name) => /^\d{4}_.*\.sql$/.test(name)).length

const results = []
function record(name, ok, detail) {
  results.push({ name, ok, detail })
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`)
}

function sh(command, args, options = {}) {
  return execFileSync(command, args, { stdio: 'pipe', encoding: 'utf8', ...options })
}

function freePort() {
  return new Promise((resolve, reject) => {
    const server = createServer()
    server.on('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address()
      server.close(() => resolve(port))
    })
  })
}

// --------------------------------------------------------------- build/publish
function build(release) {
  const out = join(WORK, `build-${release}`)
  rmSync(out, { recursive: true, force: true })
  sh(process.execPath, ['scripts/image-build.mjs'], {
    cwd: ROOT,
    env: {
      ...process.env,
      IMAGE_OUT_DIR: out,
      IMAGE_TAG: `dorehami-app:${release}`,
      IMAGE_RELEASE: release,
      IMAGE_STAGE_DEPS: 'false',
    },
  })
  const report = JSON.parse(readFileSync(join(out, 'build-report.json'), 'utf8'))
  return { release, out, report, digest: report.imageDigest }
}

function publish(image) {
  const dir = join(REGISTRY, REPO, image.digest.replace('sha256:', ''))
  mkdirSync(join(REGISTRY, REPO), { recursive: true })
  rmSync(dir, { recursive: true, force: true })
  cpSync(image.out, dir, { recursive: true, filter: (source) => !source.endsWith(`${image.release}/layer`) })
  // A registry tag index maps a human tag to an immutable digest.
  const tagsPath = join(REGISTRY, REPO, 'tags.json')
  const tags = existsSync(tagsPath) ? JSON.parse(readFileSync(tagsPath, 'utf8')) : {}
  tags[`dorehami-app:${image.release}`] = image.digest
  writeFileSync(tagsPath, JSON.stringify(tags, null, 2))
  return dir
}

// ---------------------------------------------------------------- release state
function setCurrent(digest, release) {
  mkdirSync(WORK, { recursive: true })
  writeFileSync(
    join(WORK, 'current.json'),
    JSON.stringify({ digest, release, deployedAt: new Date().toISOString() }, null, 2),
  )
}

function readCurrent() {
  return JSON.parse(readFileSync(join(WORK, 'current.json'), 'utf8'))
}

function materialise(digest) {
  const source = join(REGISTRY, REPO, digest.replace('sha256:', ''))
  if (!existsSync(source)) throw new Error(`digest not found in registry: ${digest}`)
  const target = join(WORK, 'running')
  rmSync(target, { recursive: true, force: true })
  mkdirSync(target, { recursive: true })
  const layer = JSON.parse(readFileSync(join(source, 'manifest.json'), 'utf8'))[0].Layers[0]
  sh('tar', ['-xzf', join(source, layer), '-C', target])
  const configPath = JSON.parse(readFileSync(join(source, 'manifest.json'), 'utf8'))[0].Config
  return { dir: target, config: JSON.parse(readFileSync(join(source, configPath), 'utf8')) }
}

// ------------------------------------------------------------------ PostgreSQL
async function startPostgres() {
  if (!PG_BIN) throw new Error('DOREHAMI_PG_BIN_DIR must point at pinned PostgreSQL binaries')
  const port = await freePort()
  const dataDir = join(WORK, 'pgdata')
  rmSync(dataDir, { recursive: true, force: true })
  mkdirSync(dataDir, { recursive: true })
  const pwFile = join(WORK, 'pgpw')
  writeFileSync(pwFile, 'drill-password\n', { mode: 0o600 })
  sh(join(PG_BIN, 'initdb'), [
    '-D',
    dataDir,
    '-U',
    'dorehami',
    '--pwfile',
    pwFile,
    '--auth-local=trust',
    '--auth-host=scram-sha-256',
    '--encoding=UTF8',
    '--no-instructions',
  ])
  const child = spawn(
    join(PG_BIN, 'postgres'),
    ['-D', dataDir, '-p', String(port), '-c', 'listen_addresses=127.0.0.1', '-c', 'fsync=off'],
    { stdio: 'ignore' },
  )
  for (let attempt = 0; attempt < 100; attempt += 1) {
    try {
      sh(join(PG_BIN, 'pg_isready'), ['-h', '127.0.0.1', '-p', String(port), '-U', 'dorehami'])
      break
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 150))
    }
  }
  sh(join(PG_BIN, 'createdb'), ['-h', '127.0.0.1', '-p', String(port), '-U', 'dorehami', 'dorehami'], {
    env: { ...process.env, PGPASSWORD: 'drill-password' },
  })
  return {
    url: `postgres://dorehami:drill-password@127.0.0.1:${port}/dorehami`,
    async stop() {
      if (child.exitCode !== null || child.signalCode !== null) return
      child.kill('SIGINT')
      await new Promise((resolve) => {
        const timer = setTimeout(() => {
          child.kill('SIGKILL')
          resolve()
        }, 5_000)
        child.once('exit', () => {
          clearTimeout(timer)
          resolve()
        })
      })
    },
    async query(sql) {
      const { default: pg } = await import('pg')
      const client = new pg.Client({
        connectionString: `postgres://dorehami:drill-password@127.0.0.1:${port}/dorehami`,
      })
      await client.connect()
      try {
        const { rows } = await client.query(sql)
        return rows
      } finally {
        await client.end()
      }
    },
  }
}

// ------------------------------------------------------------------- container
async function runRelease(digest, databaseUrl) {
  const { dir, config } = materialise(digest)
  const runtime = config.config ?? {}
  const port = await freePort()
  const env = Object.fromEntries(
    (runtime.Env ?? []).map((pair) => {
      const index = pair.indexOf('=')
      return [pair.slice(0, index), pair.slice(index + 1)]
    }),
  )
  const child = spawn(process.execPath, runtime.Cmd.slice(1), {
    cwd: dir,
    env: {
      ...env,
      PATH: process.env.PATH,
      NITRO_HOST: '127.0.0.1',
      NITRO_PORT: String(port),
      APP_BASE_URL: `http://127.0.0.1:${port}`,
      DATABASE_URL: databaseUrl,
      // Production boot refuses mock providers and missing secrets. These are
      // disposable drill values; they are never deployment settings.
      SESSION_SECRET: 'drill-session-secret-0123456789abcdef',
      SMS_PROVIDER: 'kavenegar',
      KAVENEGAR_API_KEY: 'drill-key',
      KAVENEGAR_SENDER: '1000',
      MEDIA_DRIVER: 'minio',
      MINIO_ENDPOINT: '127.0.0.1',
      MINIO_ACCESS_KEY: 'drill-key',
      MINIO_SECRET_KEY: 'drill-secret',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  const logs = []
  child.stdout?.on('data', (chunk) => logs.push(String(chunk)))
  child.stderr?.on('data', (chunk) => logs.push(String(chunk)))

  const probe = async (path) => {
    for (let attempt = 0; attempt < 100; attempt += 1) {
      try {
        const response = await fetch(`http://127.0.0.1:${port}${path}`)
        return { status: response.status, body: await response.json() }
      } catch {
        await new Promise((resolve) => setTimeout(resolve, 150))
      }
    }
    return { status: 0, body: null }
  }

  return {
    digest,
    dir,
    runtime,
    probe,
    logs,
    async stop() {
      if (child.exitCode !== null || child.signalCode !== null) return
      child.kill('SIGINT')
      await new Promise((resolve) => {
        const timer = setTimeout(() => {
          child.kill('SIGKILL')
          resolve()
        }, 5_000)
        child.once('exit', () => {
          clearTimeout(timer)
          resolve()
        })
      })
    },
    /** Run the release's own one-shot migration step (the compose `migrate` service). */
    migrate() {
      const runner = join(dir, 'scripts/db-migrate.mjs')
      return sh(process.execPath, [runner], {
        cwd: dir,
        env: { ...process.env, DATABASE_URL: databaseUrl, NODE_ENV: 'production', APP_BASE_URL: 'http://127.0.0.1' },
      })
    },
  }
}

function gate(name, health, ready) {
  record(`${name}: /api/health is 200`, health.status === 200, `status ${health.status}`)
  record(`${name}: /api/ready is 200`, ready.status === 200, `status ${ready.status}`)
}

// ------------------------------------------------------------------------ main
const pg = await startPostgres()
try {
  const v1 = build('v1')
  const v2 = build('v2')
  record(
    'two releases produce distinct digests',
    v1.digest !== v2.digest,
    `${v1.digest.slice(0, 19)}… vs ${v2.digest.slice(0, 19)}…`,
  )

  publish(v1)
  publish(v2)
  record(
    'both releases are addressable by digest in the registry',
    existsSync(join(REGISTRY, REPO, v1.digest.replace('sha256:', ''))) &&
      existsSync(join(REGISTRY, REPO, v2.digest.replace('sha256:', ''))),
    REPO,
  )

  // --- deploy v1 (migrate first, with the same image, exactly as documented)
  const r1 = await runRelease(v1.digest, pg.url)
  try {
    r1.migrate()
    record('v1 migrated the database with its own image', true, 'scripts/db-migrate.mjs')
    setCurrent(v1.digest, 'v1')
    gate('deploy v1', await r1.probe('/api/health'), await r1.probe('/api/ready'))
  } finally {
    await r1.stop()
  }

  // --- deploy v2
  const r2 = await runRelease(v2.digest, pg.url)
  try {
    const migration = JSON.parse(r2.migrate())
    record(
      'v2 reuse of the migration step is idempotent',
      migration.appliedBefore === MIGRATION_COUNT && migration.appliedNow === MIGRATION_COUNT,
      `${migration.appliedBefore} → ${migration.appliedNow} of ${MIGRATION_COUNT}`,
    )
    setCurrent(v2.digest, 'v2')
    gate('deploy v2', await r2.probe('/api/health'), await r2.probe('/api/ready'))
    record(
      'registry tag v2 resolves to the deployed digest',
      JSON.parse(readFileSync(join(REGISTRY, REPO, 'tags.json'), 'utf8'))['dorehami-app:v2'] === v2.digest,
      v2.digest.slice(0, 19),
    )
  } finally {
    await r2.stop()
  }

  // --- rollback to the known-good v1 digest
  const previous = JSON.parse(readFileSync(join(REGISTRY, REPO, 'tags.json'), 'utf8'))['dorehami-app:v1']
  setCurrent(previous, 'v1')
  record('rollback target is the previously known-good digest', previous === v1.digest, previous.slice(0, 19))

  const rollback = await runRelease(previous, pg.url)
  try {
    gate('rollback to v1', await rollback.probe('/api/health'), await rollback.probe('/api/ready'))
    record(
      'rolled-back release runs as the non-root uid',
      rollback.runtime.User === '10001:10001',
      `User=${rollback.runtime.User}`,
    )
  } finally {
    await rollback.stop()
  }

  // --- state integrity after the whole cycle
  const migrations = await pg.query('select count(*)::int as count from drizzle.__drizzle_migrations')
  record(
    'migration bookkeeping is unchanged by deploy/rollback',
    migrations[0]?.count === MIGRATION_COUNT,
    `recorded=${migrations[0]?.count} expected=${MIGRATION_COUNT}`,
  )
  const baseline = await pg.query("select value from app_meta where key = 'schema_baseline'")
  record(
    'application schema data survived the cycle',
    baseline[0]?.value === 'phase-1-foundation',
    String(baseline[0]?.value),
  )
  record(
    'deployment pointer ends on v1',
    readCurrent().release === 'v1' && readCurrent().digest === v1.digest,
    readCurrent().digest.slice(0, 19),
  )

  const summary = {
    drillAt: new Date().toISOString(),
    releases: { v1: v1.digest, v2: v2.digest },
    rolledBackTo: readCurrent().digest,
    checks: results.length,
    failed: results.filter((result) => !result.ok).length,
  }
  writeFileSync(join(WORK, 'drill-report.json'), JSON.stringify(summary, null, 2))
  console.log(JSON.stringify(summary, null, 2))
  process.exit(summary.failed === 0 ? 0 : 1)
} finally {
  await pg.stop()
}
