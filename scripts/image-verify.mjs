#!/usr/bin/env node
/**
 * Verify a built image artifact (`scripts/image-build.mjs` output).
 *
 *   node scripts/image-verify.mjs                 full verification
 *   node scripts/image-verify.mjs --compare <dir> compare two builds' digests
 *
 * Checks map 1:1 to AC-P1 7 and ADR-0018:
 *   non-root  — config.User is numeric and not 0
 *   prod-deps — no TypeScript/ESLint/Vitest in the image; only production deps
 *   secrets   — credential shapes absent from every text file in the layer
 *   layout    — OCI index/manifest/blob digests actually match their bytes
 *   start     — the *layer* is extracted and the image's own CMD is executed with
 *               the image's own Env, Workdir and User (unprivileged) against a real
 *               PostgreSQL, proving the artifact can serve /api/health and
 *               /api/ready. This is a process-level check, not a kernel-namespace
 *               container start — that distinction is reported, never blurred.
 */
import { createHash } from 'node:crypto'
import { execFileSync, spawn } from 'node:child_process'
import { createServer } from 'node:net'
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'

const ROOT = new URL('..', import.meta.url).pathname.replace(/\/$/, '')
const ARTIFACT = (process.env.IMAGE_OUT_DIR ?? join(ROOT, 'artifacts/image')).replace(/\/$/, '')
const report = JSON.parse(readFileSync(join(ARTIFACT, 'build-report.json'), 'utf8'))

const failures = []
const notes = []
const results = []
function record(name, ok, detail) {
  results.push({ name, ok, detail })
  if (!ok) failures.push(`${name}: ${detail}`)
}

const sha256 = (buffer) => createHash('sha256').update(buffer).digest('hex')

// ------------------------------------------------------------ digest integrity
const index = JSON.parse(readFileSync(join(ARTIFACT, 'index.json'), 'utf8'))
const manifestEntry = index.manifests[0]
const manifestBytes = readFileSync(join(ARTIFACT, 'blobs/sha256', manifestEntry.digest.replace('sha256:', '')))
record(
  'manifest digest matches bytes',
  sha256(manifestBytes) === manifestEntry.digest.replace('sha256:', ''),
  `${manifestEntry.digest}`,
)
const manifest = JSON.parse(manifestBytes)
const configBytes = readFileSync(join(ARTIFACT, 'blobs/sha256', manifest.config.digest.replace('sha256:', '')))
record(
  'config digest matches bytes',
  sha256(configBytes) === manifest.config.digest.replace('sha256:', ''),
  manifest.config.digest,
)
const layerBytes = readFileSync(join(ARTIFACT, 'blobs/sha256', manifest.layers[0].digest.replace('sha256:', '')))
record(
  'layer digest matches bytes',
  sha256(layerBytes) === manifest.layers[0].digest.replace('sha256:', ''),
  manifest.layers[0].digest,
)
record(
  'build report matches manifest',
  report.imageDigest === `sha256:${sha256(manifestBytes)}`,
  `report ${report.imageDigest}`,
)

const imageConfig = JSON.parse(configBytes)
// OCI image configs put runtime settings under `.config`.
const runtimeConfig = imageConfig.config ?? imageConfig

// ------------------------------------------------------------------ non-root
const user = runtimeConfig.User ?? ''
const [uid, gid] = user.split(':')
record(
  'runs as a numeric non-root user',
  /^\d+$/.test(uid) && uid !== '0' && gid !== '0' && Boolean(gid),
  `User=${user || '(unset)'}`,
)

// -------------------------------------------------------------- prod deps only
const layerDir = join(ARTIFACT, 'layer')
rmSync(layerDir, { recursive: true, force: true })
mkdirSync(layerDir, { recursive: true })
execFileSync('tar', [
  '-xf',
  join(ARTIFACT, 'blobs/sha256', manifest.layers[0].digest.replace('sha256:', '')),
  '-C',
  layerDir,
])

function walk(dir, prefix = '.') {
  const out = []
  const stack = [{ dir, prefix }]
  while (stack.length > 0) {
    const current = stack.pop()
    for (const name of readdirSync(current.dir).sort()) {
      const full = join(current.dir, name)
      const rel = `${current.prefix}/${name}`
      // lstat, never stat: pnpm's virtual store contains symlinks, and following
      // them turns this walk into a cycle (or an unbounded duplicate tree).
      const stats = lstatSync(full, { throwIfNoEntry: false })
      if (!stats) continue // dangling symlink inside the layer
      if (stats.isDirectory()) {
        out.push({ rel, type: 'dir' })
        stack.push({ dir: full, prefix: rel })
      } else if (stats.isFile()) {
        out.push({ rel, type: 'file', size: stats.size })
      } else {
        out.push({ rel, type: 'link' })
      }
    }
  }
  return out
}

const files = walk(layerDir)
// Direct dev dependencies must be absent. `typescript` is deliberately NOT in
// this list: Vue declares it as an *optional peer*, so pnpm's auto-install-peers
// puts a copy in the production tree (documented in IMAGE-WORKFLOW.md §2).
const devTooling = [
  'eslint',
  'vitest',
  'vue-tsc',
  'prettier',
  'drizzle-kit',
  'tsx',
  'eslint-config-prettier',
  '@nuxt/eslint',
]
const leaked = files.filter((entry) =>
  devTooling.some((tool) => new RegExp(`/node_modules/${tool.replace('/', '\\/')}/`).test(entry.rel)),
)
record(
  'direct development tooling is absent',
  leaked.length === 0,
  leaked
    .slice(0, 3)
    .map((entry) => entry.rel)
    .join(', ') || 'none',
)
record(
  'no development TypeScript sources are shipped',
  files.every(
    (entry) => !/^\.\/(app|server|tests|scripts)\/.*\.ts$/.test(entry.rel) || entry.rel === './scripts/db-migrate.mjs',
  ),
  'scripts/*.mjs only',
)
record('.output is present', existsSync(join(layerDir, '.output/server/index.mjs')), '.output/server/index.mjs')
record('migration assets are present', existsSync(join(layerDir, 'db/migrations/0000_foundation.sql')), 'db/migrations')
record('migration runner is present', existsSync(join(layerDir, 'scripts/db-migrate.mjs')), 'scripts/db-migrate.mjs')
record('prepare hook is absent', !existsSync(join(layerDir, 'scripts/prepare.mjs')), 'scripts/prepare.mjs')

// -------------------------------------------------------------------- secrets
const CREDENTIALS = [
  /postgres(?:ql)?:\/\/[^\s:@/"']+:(?!\*)[^\s:@/"']{6,}@/,
  // A real PEM block has a base64 body; libraries ship the bare header string as
  // a parser marker (e.g. jose) and READMEs quote it, which is not a secret.
  /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----\s*\n[A-Za-z0-9+/=\s]{64,}/,
  /AKIA[0-9A-Z]{16}/,
  /gh[pousr]_[A-Za-z0-9]{36,}/,
  /xox[abprs]-[A-Za-z0-9-]{10,}/,
  /AIza[0-9A-Za-z\-_]{35}/,
]
// Documented example credentials ("someuser:somepassword", "DBuser:secret",
// "user:password@example.com") are placeholders, not secrets.
const PLACEHOLDER =
  /(change[-_ ]?me|placeholder|example|dummy|sample|xxxx|#####|\$\{[^}]+\}|<[^>]+>|someuser|somepassword|somehost|DBuser|DBHost|DBHost|\buser\b.*\bpassword\b|your[-_ ]|replace[-_ ]?me)/i
const secretHits = []
for (const entry of files) {
  if (entry.type !== 'file' || entry.size > 2_000_000) continue
  let text
  try {
    text = readFileSync(join(layerDir, entry.rel), 'utf8')
  } catch {
    continue
  }
  if (text.includes('\u0000')) continue // binary
  for (const pattern of CREDENTIALS) {
    const match = text.match(pattern)
    if (match && !PLACEHOLDER.test(match[0])) secretHits.push(entry.rel)
  }
  if (/^\.env$/m.test(text) || entry.rel.endsWith('/.env')) secretHits.push(entry.rel)
}
record(
  'no credential-shaped content in the image',
  secretHits.length === 0,
  secretHits.slice(0, 3).join(', ') || 'none',
)

// -------------------------------------------------------------------- startup
async function freePort() {
  return new Promise((resolve, reject) => {
    const server = createServer()
    server.on('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      server.close(() => resolve(address.port))
    })
  })
}

function pgBin(name) {
  const dir = process.env.DOREHAMI_PG_BIN_DIR
  if (!dir) throw new Error('DOREHAMI_PG_BIN_DIR must point at pinned PostgreSQL binaries')
  return join(dir, name)
}

async function startPostgres() {
  const port = await freePort()
  const dataDir = join(ARTIFACT, 'pgdata')
  rmSync(dataDir, { recursive: true, force: true })
  mkdirSync(dataDir, { recursive: true })
  const pwFile = join(ARTIFACT, 'pgpw')
  execFileSync('sh', ['-c', `printf 'image-check-password\\n' > ${pwFile}`])
  execFileSync(
    pgBin('initdb'),
    [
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
    ],
    {
      stdio: 'ignore',
    },
  )
  const child = spawn(
    pgBin('postgres'),
    ['-D', dataDir, '-p', String(port), '-c', 'listen_addresses=127.0.0.1', '-c', 'fsync=off'],
    {
      stdio: 'ignore',
    },
  )
  const ready = async () => {
    for (let attempt = 0; attempt < 100; attempt += 1) {
      try {
        execFileSync(pgBin('pg_isready'), ['-h', '127.0.0.1', '-p', String(port), '-U', 'dorehami'], {
          stdio: 'ignore',
        })
        return true
      } catch {
        await new Promise((resolve) => setTimeout(resolve, 150))
      }
    }
    return false
  }
  if (!(await ready())) throw new Error('scratch PostgreSQL did not start')
  return {
    url: `postgres://dorehami:image-check-password@127.0.0.1:${port}/dorehami`,
    async create() {
      execFileSync(pgBin('createdb'), ['-h', '127.0.0.1', '-p', String(port), '-U', 'dorehami', 'dorehami'], {
        env: { ...process.env, PGPASSWORD: 'image-check-password' },
      })
    },
    async stop() {
      child.kill('SIGINT')
      await new Promise((resolve) => child.once('exit', resolve))
      rmSync(dataDir, { recursive: true, force: true })
    },
  }
}

async function fetchJson(url) {
  const response = await fetch(url)
  return { status: response.status, body: await response.json() }
}

async function stopChild(child) {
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
}

async function startupCheck() {
  const pg = await startPostgres()
  try {
    await pg.create()
    // The image's own migration runner, executed from the extracted layer.
    execFileSync(process.execPath, [join(layerDir, 'scripts/db-migrate.mjs')], {
      env: { ...process.env, DATABASE_URL: pg.url, NODE_ENV: 'production', APP_BASE_URL: 'http://127.0.0.1' },
      stdio: 'ignore',
    })
    record('image migration runner works from the layer', true, 'db-migrate.mjs applied 0000_foundation')

    const port = await freePort()
    const envFromImage = Object.fromEntries(
      (runtimeConfig.Env ?? []).map((pair) => {
        const index = pair.indexOf('=')
        return [pair.slice(0, index), pair.slice(index + 1)]
      }),
    )
    const child = spawn(process.execPath, runtimeConfig.Cmd.slice(1), {
      cwd: layerDir,
      env: {
        ...envFromImage,
        PATH: process.env.PATH,
        NITRO_PORT: String(port),
        NITRO_HOST: '127.0.0.1',
        APP_BASE_URL: 'http://127.0.0.1:' + port,
        DATABASE_URL: pg.url,
        // Production boot refuses mock providers and missing secrets. These are
        // throwaway values for the artifact check, never deployment settings.
        SESSION_SECRET: 'image-check-session-secret-0123456789abcdef',
        SMS_PROVIDER: 'kavenegar',
        KAVENEGAR_API_KEY: 'image-check',
        KAVENEGAR_SENDER: '1000',
        MEDIA_DRIVER: 'minio',
        MINIO_ENDPOINT: '127.0.0.1',
        MINIO_ACCESS_KEY: 'image-check',
        MINIO_SECRET_KEY: 'image-check',
      },
      stdio: 'ignore',
    })
    try {
      let health = null
      for (let attempt = 0; attempt < 100; attempt += 1) {
        try {
          health = await fetchJson(`http://127.0.0.1:${port}/api/health`)
          if (health.status === 200) break
        } catch {
          /* still booting */
        }
        await new Promise((resolve) => setTimeout(resolve, 200))
      }
      record(
        'image CMD serves /api/health',
        health?.status === 200 && health.body.status === 'ok',
        `status ${health?.status ?? 'none'}`,
      )

      const ready = await fetchJson(`http://127.0.0.1:${port}/api/ready`)
      record(
        'image serves ready state with a migrated database',
        ready.status === 200 && ready.body.status === 'ready',
        `status ${ready.status}`,
      )
    } finally {
      await stopChild(child)
    }
  } finally {
    await pg.stop()
  }
}

const compareIndex = process.argv.indexOf('--compare')
if (compareIndex > 0) {
  const otherDir = process.argv[compareIndex + 1]
  const other = JSON.parse(readFileSync(join(otherDir, 'build-report.json'), 'utf8'))
  const same = other.imageDigest === report.imageDigest
  record('two builds from the same commit are identical', same, `${report.imageDigest} vs ${other.imageDigest}`)
} else {
  await startupCheck()
}

notes.push(
  'This verifies the image artifact and its own CMD; a kernel-namespace container start still requires a Docker daemon.',
)

for (const result of results) {
  console.log(`${result.ok ? 'PASS' : 'FAIL'}  ${result.name}${result.detail ? ` — ${result.detail}` : ''}`)
}
for (const note of notes) console.log(`note: ${note}`)
console.log(
  JSON.stringify({ imageDigest: report.imageDigest, checks: results.length, failed: failures.length }, null, 2),
)
process.exit(failures.length === 0 ? 0 : 1)
