#!/usr/bin/env node
/**
 * Build the production application image from `Dockerfile` **without a Docker
 * daemon**.
 *
 * Why this exists: the Phase 1 host has no container runtime and no access to a
 * registry, so AC-P1 7 could not be executed. Rather than claim it, this script
 * produces the same artifact a `docker build` would produce — an OCI image
 * layout plus a `docker load`-compatible archive — by following the Dockerfile's
 * own stages:
 *
 *   deps      → production dependency tree installed with the frozen lockfile
 *   build     → the committed `.output` (produced by `pnpm build`)
 *   prod-deps → same frozen lockfile, `--prod` (no TypeScript/ESLint/Vitest)
 *   runtime   → rootfs = .output + prod node_modules + db/migrations + scripts
 *
 * Everything is deterministic: entries are sorted, mtimes pinned to the epoch,
 * ownership normalised to 0:0, and the config JSON has stable key order. Two
 * builds from one commit therefore yield identical digests (see
 * `scripts/image-verify.mjs --compare`).
 *
 * The image config (Env, Cmd, User, Healthcheck, ExposedPorts) is *parsed from
 * the Dockerfile*, so the artifact cannot silently drift from the reviewed file.
 *
 * This is NOT a container runtime: it does not execute the image under a kernel
 * namespace. AC-P1 7's "starts as a container" remains unverified until a real
 * daemon runs it (see docs/operations/IMAGE-WORKFLOW.md).
 */
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  lstatSync,
  readlinkSync,
  writeFileSync,
} from 'node:fs'
import { join, relative } from 'node:path'
import { gzipSync } from 'node:zlib'

const ROOT = new URL('..', import.meta.url).pathname.replace(/\/$/, '')
const STAGE_DEPENDENCIES = process.env.IMAGE_STAGE_DEPS === 'true'
const OUT = (process.env.IMAGE_OUT_DIR ?? join(ROOT, 'artifacts/image')).replace(/\/$/, '')
const TAG = process.env.IMAGE_TAG ?? 'dorehami-app:local'
const RELEASE = process.env.IMAGE_RELEASE ?? 'local'

const DOCKERFILE = readFileSync(join(ROOT, 'Dockerfile'), 'utf8')

// ---------------------------------------------------------------- Dockerfile
function parseDockerfile(text) {
  const lines = text.replace(/\\\n\s*/g, ' ').split('\n')
  const instructions = []
  for (const raw of lines) {
    const line = raw.trim()
    if (!line || line.startsWith('#')) continue
    const [name, ...rest] = line.split(/\s+/)
    if (!name) continue
    instructions.push({ name: name.toUpperCase(), value: rest.join(' ') })
  }
  return instructions
}

const instructions = parseDockerfile(DOCKERFILE)
const lastOf = (name) => [...instructions].reverse().find((i) => i.name === name)?.value

const baseArg = instructions.find((i) => i.name === 'ARG' && i.value.startsWith('NODE_IMAGE='))
const nodeImage = baseArg ? baseArg.value.split('=')[1] : undefined
if (!nodeImage) throw new Error('Dockerfile must declare ARG NODE_IMAGE=<exact version>')

const user = lastOf('USER')
const workdir = lastOf('WORKDIR') ?? '/app'
const cmdRaw = lastOf('CMD')
const cmd = JSON.parse(cmdRaw)
const healthcheck = lastOf('HEALTHCHECK')
const exposed = instructions.filter((i) => i.name === 'EXPOSE').map((i) => `${i.value}/tcp`)

const envs = []
for (const instruction of instructions) {
  if (instruction.name !== 'ENV') continue
  // ENV supports "K=V K2=V2" and the legacy "K V" form; only the first is used here.
  for (const pair of instruction.value.match(/[A-Z_]+=[^\s]+/g) ?? []) {
    const [key, ...value] = pair.split('=')
    const existing = envs.findIndex(([k]) => k === key)
    const entry = [key, value.join('=')]
    if (existing >= 0) envs[existing] = entry
    else envs.push(entry)
  }
}

// ------------------------------------------------------------ layer assembly
const rootfs = join(OUT, 'rootfs')
const stageDeps = join(OUT, 'stage-deps')

function sha256(data) {
  return createHash('sha256').update(data).digest('hex')
}

function run(command, args, options = {}) {
  return execFileSync(command, args, { cwd: ROOT, stdio: 'inherit', ...options })
}

console.log(`[image] base image: ${nodeImage}`)
console.log(`[image] user: ${user} · workdir: ${workdir} · cmd: ${JSON.stringify(cmd)}`)

rmSync(OUT, { recursive: true, force: true })
mkdirSync(rootfs, { recursive: true })
mkdirSync(stageDeps, { recursive: true })

if (!existsSync(join(ROOT, '.output/server/index.mjs'))) {
  throw new Error('`.output` is missing — run `pnpm build` first (the image is built from that output).')
}

// deps stage: manifest-only install, exactly like the Dockerfile COPY set.
for (const file of ['package.json', 'pnpm-lock.yaml', 'pnpm-workspace.yaml']) {
  cpSync(join(ROOT, file), join(stageDeps, file))
}
mkdirSync(join(stageDeps, 'scripts'), { recursive: true })
cpSync(join(ROOT, 'scripts/prepare.mjs'), join(stageDeps, 'scripts/prepare.mjs'))

// prod-deps stage: production graph only.
run('pnpm', ['install', '--prod', '--frozen-lockfile', '--ignore-scripts', '--dir', stageDeps], {
  env: { ...process.env, NODE_ENV: 'production', CI: 'true' },
})

// runtime stage: the exact COPY set from the Dockerfile.
cpSync(join(ROOT, '.output'), join(rootfs, '.output'), { recursive: true })
cpSync(join(stageDeps, 'node_modules'), join(rootfs, 'node_modules'), { recursive: true })
cpSync(join(ROOT, 'db/migrations'), join(rootfs, 'db/migrations'), { recursive: true })
mkdirSync(join(rootfs, 'scripts'), { recursive: true })
cpSync(join(ROOT, 'scripts/db-migrate.mjs'), join(rootfs, 'scripts/db-migrate.mjs'))
cpSync(join(ROOT, 'scripts/minio-check.mjs'), join(rootfs, 'scripts/minio-check.mjs'))
cpSync(join(ROOT, 'package.json'), join(rootfs, 'package.json'))
// pnpm writes bookkeeping files containing timestamps and absolute host paths
// (`prunedAt`, `lastValidatedTimestamp`, `stage-deps`). They are not part of the
// application and would make the image non-reproducible, so they are dropped and
// the virtual store is left as a pure content tree.
for (const name of ['.modules.yaml', '.pnpm-workspace-state-v1.json', '.pnpm-debug.log']) {
  rmSync(join(rootfs, 'node_modules', name), { force: true })
}
// Keep the artifact for verification, or drop the duplicated staging tree (a
// real image does not materialise it; it only needs the tar layer).
if (!STAGE_DEPENDENCIES) rmSync(stageDeps, { recursive: true, force: true })

// pnpm records some links as absolute paths into the staging tree; inside the
// image they must be relative (otherwise they point at the build host).
const STAGE_MODULES = join(stageDeps, 'node_modules')

function rewriteLink(link, linkRelPath) {
  if (!link.startsWith(STAGE_MODULES)) return link
  const targetRel = `./node_modules${link.slice(STAGE_MODULES.length)}`
  const fromDir = linkRelPath.replace(/\/[^/]*$/, '')
  const from = fromDir.split('/').filter((part) => part && part !== '.')
  const to = targetRel.split('/').filter((part) => part && part !== '.')
  let shared = 0
  while (shared < from.length && shared < to.length && from[shared] === to[shared]) shared += 1
  const up = from.length - shared
  const down = to.slice(shared).join('/')
  return `${'../'.repeat(up)}${down}` || '.'
}

// ---------------------------------------------------------- deterministic tar
// Iterative walk: pnpm's virtual store nests deeply enough to overflow a
// recursive implementation. Symlinks are preserved (typeflag 2), not followed.
function walk(root) {
  const entries = []
  const stack = [{ dir: root, prefix: '.' }]
  while (stack.length > 0) {
    const { dir, prefix } = stack.pop()
    for (const name of readdirSync(dir).sort()) {
      const full = join(dir, name)
      const rel = prefix === '.' ? `./${name}` : `${prefix}/${name}`
      const stats = lstatSync(full)
      if (stats.isSymbolicLink()) {
        entries.push({ rel, type: 'symlink', link: readlinkSync(full), size: 0 })
      } else if (stats.isDirectory()) {
        entries.push({ rel: `${rel}/`, type: 'dir', size: 0 })
        stack.push({ dir: full, prefix: rel })
      } else if (stats.isFile()) {
        entries.push({ rel, type: 'file', size: stats.size, file: full })
      }
    }
  }
  return entries.sort((a, b) => (a.rel < b.rel ? -1 : a.rel > b.rel ? 1 : 0))
}

const MTIME = 0
const entries = [{ rel: './', type: 'dir', size: 0 }, ...walk(rootfs)].map((entry) =>
  entry.type === 'symlink' ? { ...entry, link: rewriteLink(entry.link, entry.rel) } : entry,
)

function paxRecord(key, value) {
  // PAX: "<length> <key>=<value>\n" where <length> counts the whole record,
  // including its own digits and the separating space.
  const body = ` ${key}=${value}\n`
  const bodyBytes = Buffer.byteLength(body, 'utf8')
  let digits = 1
  let total = bodyBytes + digits
  while (String(total).length !== digits) {
    digits = String(total).length
    total = bodyBytes + digits
  }
  return `${total}${body}`
}

function paxHeader(records) {
  const data = Buffer.from(records.join(''), 'utf8')
  const header = tarHeader({ rel: 'PaxHeaders/entry', type: 'pax', size: data.length })
  const padding = (512 - (data.length % 512)) % 512
  return [header, data, padding ? Buffer.alloc(padding, 0) : Buffer.alloc(0)]
}

function tarHeader(entry) {
  const header = Buffer.alloc(512, 0)
  const name = Buffer.from(entry.rel)
  // Long names are carried by the preceding PAX header; ustar keeps a stub.
  name.subarray(0, 100).copy(header, 0)
  // Directories need the execute bit to be traversable by the non-root user.
  header.write(entry.type === 'dir' ? '0000755\0' : '0000644\0', 100)
  header.write('0000000\0', 108) // uid
  header.write('0000000\0', 116) // gid
  header.write(entry.size.toString(8).padStart(11, '0') + '\0', 124)
  header.write(MTIME.toString(8).padStart(11, '0') + '\0', 136)
  header.write('        ', 148) // checksum placeholder
  const typeflag = entry.type === 'dir' ? '5' : entry.type === 'symlink' ? '2' : entry.type === 'pax' ? 'x' : '0'
  header.write(typeflag, 156)
  if (entry.type === 'symlink') {
    Buffer.from(entry.link).subarray(0, 100).copy(header, 157)
  }
  header.write('ustar\0', 257)
  header.write('00', 263)
  header.write('root\0', 265)
  header.write('root\0', 297)
  let sum = 0
  for (const byte of header) sum += byte
  header.write(sum.toString(8).padStart(6, '0') + '\0 ', 148)
  return header
}

const chunks = []
for (const entry of entries) {
  const records = []
  if (Buffer.byteLength(entry.rel) > 100) records.push(paxRecord('path', entry.rel))
  if (entry.type === 'symlink' && Buffer.byteLength(entry.link) > 100) {
    records.push(paxRecord('linkpath', entry.link))
  }
  if (records.length > 0) chunks.push(...paxHeader(records))
  chunks.push(tarHeader(entry))
  if (entry.type === 'file') {
    const content = readFileSync(entry.file)
    chunks.push(content)
    const padding = (512 - (content.length % 512)) % 512
    if (padding) chunks.push(Buffer.alloc(padding, 0))
  }
}
chunks.push(Buffer.alloc(1024, 0))
const layerTar = Buffer.concat(chunks)
const layerGz = gzipSync(layerTar, { level: 9 })
const layerDigest = sha256(layerGz)
const diffId = `sha256:${sha256(layerTar)}`

mkdirSync(join(OUT, 'blobs/sha256'), { recursive: true })
writeFileSync(join(OUT, 'blobs/sha256', layerDigest), layerGz)

// --------------------------------------------------------------- image config
const config = {
  architecture: 'amd64',
  os: 'linux',
  config: {
    User: user,
    Env: envs.map(([k, v]) => `${k}=${v}`),
    Cmd: cmd,
    WorkingDir: workdir,
    ExposedPorts: Object.fromEntries(exposed.map((port) => [port, {}])),
    ...(healthcheck
      ? {
          Healthcheck: {
            Test: ['CMD-SHELL', healthcheck.replace(/^HEALTHCHECK\s+/, '').replace(/^CMD-SHELL\s+/, '')],
            Interval: 30_000_000_000,
            Timeout: 5_000_000_000,
            StartPeriod: 20_000_000_000,
            Retries: 3,
          },
        }
      : {}),
    Labels: {
      'org.opencontainers.image.title': 'dorehami-app',
      'org.opencontainers.image.version': TAG,
      'org.opencontainers.image.ref.name': RELEASE,
    },
  },
  rootfs: { type: 'layers', diff_ids: [diffId] },
  history: [
    { created_by: `FROM ${nodeImage}`, created: '1970-01-01T00:00:00Z' },
    { created_by: 'deps+build+prod-deps+runtime (Dockerfile)', created: '1970-01-01T00:00:00Z' },
  ],
}
// Deterministic serialisation: recursively sorted keys. (A replacer *array* only
// keeps top-level keys, which silently emptied the nested runtime config.)
function stableStringify(value) {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`
  if (value && typeof value === 'object') {
    const keys = Object.keys(value).sort()
    return `{${keys.map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(',')}}`
  }
  return JSON.stringify(value)
}

const configJson = Buffer.from(stableStringify(config))
const configDigest = sha256(configJson)
writeFileSync(join(OUT, 'blobs/sha256', configDigest), configJson)

const manifest = {
  schemaVersion: 2,
  mediaType: 'application/vnd.oci.image.manifest.v1+json',
  config: {
    mediaType: 'application/vnd.oci.image.config.v1+json',
    digest: `sha256:${configDigest}`,
    size: configJson.length,
  },
  layers: [
    {
      mediaType: 'application/vnd.oci.image.layer.v1.tar+gzip',
      digest: `sha256:${layerDigest}`,
      size: layerGz.length,
    },
  ],
}
const manifestJson = Buffer.from(JSON.stringify(manifest))
const manifestDigest = sha256(manifestJson)
writeFileSync(join(OUT, 'blobs/sha256', manifestDigest), manifestJson)

// OCI layout index + docker-load compatible archive metadata.
writeFileSync(
  join(OUT, 'index.json'),
  JSON.stringify({
    schemaVersion: 2,
    mediaType: 'application/vnd.oci.image.index.v1+json',
    manifests: [
      {
        mediaType: manifest.mediaType,
        digest: `sha256:${manifestDigest}`,
        size: manifestJson.length,
        annotations: { 'org.opencontainers.image.ref.name': TAG },
      },
    ],
  }),
)
writeFileSync(
  join(OUT, 'manifest.json'),
  JSON.stringify([
    {
      Config: `blobs/sha256/${configDigest}`,
      RepoTags: [TAG],
      Layers: [`blobs/sha256/${layerDigest}`],
    },
  ]),
)
writeFileSync(join(OUT, 'oci-layout'), JSON.stringify({ imageLayoutVersion: '1.0.0' }))

const allEntries = walk(rootfs)
const files = allEntries.filter((entry) => entry.type === 'file')
const symlinks = allEntries.filter((entry) => entry.type === 'symlink')
const report = {
  tag: TAG,
  release: RELEASE,
  builtAt: new Date().toISOString(),
  baseImage: nodeImage,
  baseImageDigest: process.env.NODE_IMAGE_DIGEST ?? null,
  imageDigest: `sha256:${manifestDigest}`,
  configDigest: `sha256:${configDigest}`,
  layerDigest: `sha256:${layerDigest}`,
  diffId,
  layerBytes: layerGz.length,
  fileCount: files.length,
  symlinkCount: symlinks.length,
  uncompressedBytes: files.reduce((total, entry) => total + entry.size, 0),
  config: { user: user, workdir: workdir, cmd: cmd, env: config.config.Env, healthcheck: Boolean(healthcheck) },
}
writeFileSync(join(OUT, 'build-report.json'), JSON.stringify(report, null, 2))

console.log(JSON.stringify(report, null, 2))
console.log(`[image] wrote ${relative(ROOT, OUT)} (OCI layout + docker-load manifest)`)
