/**
 * Downloads and unpacks the pinned PostgreSQL binaries used by integration
 * tests (E-3/E-4). The download is content-addressed and verified against
 * `pg-binary.lock.json`; the result is cached outside the repository.
 *
 * Production never uses this path — Compose uses the digest-pinned official
 * `postgres` image. This exists so tests can start a real, disposable server on
 * machines/CI runners without a system PostgreSQL install.
 *
 * Supported: linux-x64 (CI runner). Elsewhere, set `TEST_DATABASE_URL` and the
 * harness uses your server instead of spawning one.
 */
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

const lock = JSON.parse(readFileSync(new URL('./pg-binary.lock.json', import.meta.url), 'utf8')) as {
  postgresVersion: string
  wheelUrl: string
  wheelSha256: string
  innerArchive: string
}

const cacheRoot = process.env.DOREHAMI_PG_CACHE ?? join(homedir(), '.cache', 'dorehami-test-pg')
const installDir = join(cacheRoot, `pg-${lock.postgresVersion}`)
const binDir = join(installDir, 'bin')

export function postgresBin(name: 'postgres' | 'initdb' | 'pg_ctl' | 'pg_dump' | 'pg_restore' | 'psql'): string {
  return join(binDir, name)
}

export function hasInstalledBinaries(): boolean {
  return existsSync(postgresBin('initdb')) && existsSync(postgresBin('postgres'))
}

export async function ensurePostgresBinaries(): Promise<string> {
  if (hasInstalledBinaries()) return binDir
  if (process.platform !== 'linux' || process.arch !== 'x64') {
    throw new Error(
      `Pinned test PostgreSQL binaries are only provided for linux-x64; this host is ${process.platform}-${process.arch}. ` +
        'Set TEST_DATABASE_URL to an existing PostgreSQL 17/18 server to run integration tests.',
    )
  }

  mkdirSync(cacheRoot, { recursive: true })
  const wheelPath = join(cacheRoot, `postgresql-binaries-${lock.postgresVersion}.whl`)
  if (!existsSync(wheelPath)) {
    const response = await fetch(lock.wheelUrl)
    if (!response.ok) throw new Error(`Could not download PostgreSQL test binaries (HTTP ${response.status})`)
    const buffer = Buffer.from(await response.arrayBuffer())
    const digest = createHash('sha256').update(buffer).digest('hex')
    if (digest !== lock.wheelSha256) {
      throw new Error(`PostgreSQL test binary checksum mismatch: expected ${lock.wheelSha256}, got ${digest}`)
    }
    writeFileSync(wheelPath, buffer)
  }

  // The wheel is a zip archive; `unzip` is present on GitHub's ubuntu runners.
  const unpackDir = join(cacheRoot, 'unpack')
  mkdirSync(unpackDir, { recursive: true })
  execFileSync('unzip', ['-o', '-q', wheelPath, '-d', unpackDir], { stdio: 'inherit' })
  const inner = join(unpackDir, lock.innerArchive)
  if (!existsSync(inner)) throw new Error(`Expected ${lock.innerArchive} inside the PostgreSQL wheel`)
  mkdirSync(installDir, { recursive: true })
  execFileSync('tar', ['-xzf', inner, '-C', installDir, '--strip-components=1'], { stdio: 'inherit' })

  if (!hasInstalledBinaries()) throw new Error('PostgreSQL binaries were unpacked but initdb/postgres are missing')
  return binDir
}
