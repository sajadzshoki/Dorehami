#!/usr/bin/env node
/**
 * Produce/verify a release manifest from the locally built OCI artifact.
 *
 * The manifest is the deployment's immutable identity: image digest, git commit,
 * build cleanliness and the migration whose schema the image expects. It is
 * written under `artifacts/` (gitignored) and copied to the release record on the
 * deployment host; it never contains credentials.
 *
 *   node scripts/release-manifest.mjs [--artifact artifacts/image] [--out artifacts/release-manifest.json]
 *   node scripts/release-manifest.mjs --verify artifacts/release-manifest.json
 */
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const ROOT = new URL('..', import.meta.url).pathname.replace(/\/$/, '')
const args = process.argv.slice(2)
const valueOf = (name, fallback) => {
  const index = args.indexOf(name)
  return index >= 0 ? args[index + 1] : fallback
}
const DIGEST = /^sha256:[0-9a-f]{64}$/

function git(...command) {
  return execFileSync('git', command, { cwd: ROOT, encoding: 'utf8' }).trim()
}

function latestMigration() {
  const files = readdirSync(join(ROOT, 'db/migrations'))
    .filter((name) => /^\d{4}_.*\.sql$/.test(name))
    .sort()
  return files.at(-1) ?? null
}

function exit(message) {
  console.error(`release-manifest: ${message}`)
  process.exit(1)
}

const verifyPath = valueOf('--verify')
if (verifyPath) {
  if (!existsSync(verifyPath)) exit(`manifest not found: ${verifyPath}`)
  const manifest = JSON.parse(readFileSync(verifyPath, 'utf8'))
  if (!DIGEST.test(manifest.image?.digest ?? '')) exit('manifest image digest is malformed')
  if (!/^[0-9a-f]{40}$/.test(manifest.git?.commit ?? '')) exit('manifest git commit is malformed')
  if (manifest.schema?.latestMigration !== latestMigration()) {
    exit(`manifest migration ${manifest.schema?.latestMigration} is not the repository's latest`)
  }
  console.log(`release-manifest: valid ${manifest.image.digest} @ ${manifest.git.commit.slice(0, 12)}`)
  process.exit(0)
}

const artifactDir = valueOf('--artifact', join(ROOT, 'artifacts/image'))
const reportPath = join(artifactDir, 'build-report.json')
if (!existsSync(reportPath)) exit(`build report not found: ${reportPath} (run pnpm image:build first)`)
const report = JSON.parse(readFileSync(reportPath, 'utf8'))
if (!DIGEST.test(report.imageDigest ?? '')) exit('build report has no valid image digest')

const commit = git('rev-parse', 'HEAD')
const porcelain = git('status', '--porcelain')
const manifest = {
  schemaVersion: 1,
  builtAt: new Date().toISOString(),
  image: {
    repository: report.tag ?? report.imageTag ?? report.repository ?? null,
    digest: report.imageDigest,
    baseImage: report.baseImage ?? null,
  },
  git: { commit, dirty: porcelain.length > 0 },
  schema: { latestMigration: latestMigration() },
  runtime: { node: process.version.replace(/^v/, '') },
  notes: 'Generated locally; no registry push or production deployment is implied.',
}

const out = valueOf('--out', join(ROOT, 'artifacts/release-manifest.json'))
writeFileSync(out, `${JSON.stringify(manifest, null, 2)}\n`)
console.log(JSON.stringify(manifest, null, 2))
console.log(`release-manifest: wrote ${out}`)
