/**
 * Disposable PostgreSQL server for integration tests.
 *
 * Two modes:
 *  - `TEST_DATABASE_URL` set  → use that server; each test gets a fresh database.
 *  - otherwise (linux-x64)    → download the pinned binaries and start a
 *                               temporary cluster in the OS temp dir.
 *
 * The cluster is created per run, listens on a random free port on
 * 127.0.0.1 only, uses trust auth locally, and is deleted on teardown — never a
 * developer's persistent database (AC-P1 9).
 */
import { execFileSync, spawn } from 'node:child_process'
import { mkdirSync, rmSync, writeFileSync, appendFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ensurePostgresBinaries, postgresBin } from './ensure-postgres'

export interface TestDatabaseServer {
  /** Base URL without a database name; append `/dbname`. */
  baseUrl: string
  version: string
  /** Create a new empty database and return its connection string. */
  createDatabase(name: string): Promise<string>
  stop(): Promise<void>
}

async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer()
    server.unref()
    server.on('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      const port = typeof address === 'object' && address ? address.port : 0
      server.close(() => resolve(port))
    })
  })
}

let portIsListening = false

export async function startTestDatabaseServer(): Promise<TestDatabaseServer> {
  const external = process.env.TEST_DATABASE_URL
  if (external) {
    return externalServer(external)
  }

  await ensurePostgresBinaries()
  const port = await freePort()
  const dataDir = join(tmpdir(), `dorehami-pg-${port}-${process.pid}`)
  const logFile = join(tmpdir(), `dorehami-pg-${port}.log`)

  // initdb requires an empty target directory; keep the password file outside it.
  const pwFile = join(tmpdir(), `dorehami-pg-pw-${port}`)
  writeFileSync(pwFile, 'test-only-password\n', { mode: 0o600 })
  mkdirSync(dataDir, { recursive: true })
  execFileSync(postgresBin('initdb'), [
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
    postgresBin('postgres'),
    ['-D', dataDir, '-p', String(port), '-c', 'listen_addresses=127.0.0.1', '-c', 'fsync=off'],
    {
      stdio: ['ignore', 'ignore', 'pipe'],
    },
  )
  child.stderr?.on('data', (chunk: Buffer) => appendFileSync(logFile, chunk))

  portIsListening = false
  const started = Date.now()
  while (Date.now() - started < 30_000) {
    if (child.exitCode !== null) {
      throw new Error(`postgres exited early (code ${child.exitCode}) — see ${logFile}`)
    }
    if (await canConnect(`postgres://dorehami:test-only-password@127.0.0.1:${port}/postgres`)) {
      portIsListening = true
      break
    }
    await new Promise((resolve) => setTimeout(resolve, 200))
  }
  if (!portIsListening) throw new Error(`PostgreSQL did not become ready — see ${logFile}`)

  const baseUrl = `postgres://dorehami:test-only-password@127.0.0.1:${port}`
  const version = execFileSync(postgresBin('postgres'), ['--version'], { encoding: 'utf8' }).trim()

  return {
    baseUrl,
    version,
    async createDatabase(name: string) {
      // Identifiers are test-controlled constants, not user input.
      execFileSync(postgresBin('psql'), [
        `${baseUrl}/postgres`,
        '-v',
        'ON_ERROR_STOP=1',
        '-c',
        `CREATE DATABASE "${name.replaceAll('"', '""')}"`,
      ])
      return `${baseUrl}/${name}`
    },
    async stop() {
      child.kill('SIGINT')
      await new Promise<void>((resolve) => {
        if (child.exitCode !== null) return resolve()
        child.once('exit', () => resolve())
        setTimeout(() => {
          child.kill('SIGKILL')
          resolve()
        }, 5_000)
      })
      portIsListening = false
      rmSync(dataDir, { recursive: true, force: true })
    },
  }
}

async function canConnect(url: string): Promise<boolean> {
  const { default: pg } = await import('pg')
  const client = new pg.Client({ connectionString: url, connectionTimeoutMillis: 2_000 })
  try {
    await client.connect()
    await client.query('select 1')
    return true
  } catch {
    return false
  } finally {
    await client.end().catch(() => undefined)
  }
}

async function externalServer(url: string): Promise<TestDatabaseServer> {
  const parsed = new URL(url)
  parsed.pathname = '/postgres'
  const adminUrl = parsed.toString()
  const { default: pg } = await import('pg')
  const client = new pg.Client({ connectionString: adminUrl })
  await client.connect()
  const { rows } = await client.query<{ version: string }>('select version() as version')
  await client.end()
  return {
    baseUrl: url.replace(/\/[^/]*$/, ''),
    version: rows[0]?.version ?? 'unknown',
    async createDatabase(name: string) {
      const admin = new pg.Client({ connectionString: adminUrl })
      await admin.connect()
      await admin.query(`DROP DATABASE IF EXISTS "${name.replaceAll('"', '""')}"`)
      await admin.query(`CREATE DATABASE "${name.replaceAll('"', '""')}"`)
      await admin.end()
      return `${url.replace(/\/[^/]*$/, '')}/${name}`
    },
    async stop() {
      /* external server: nothing to stop */
    },
  }
}
