/**
 * Application-image checks (ADR-0018 E-1).
 *
 * Two tiers, because the checks must be honest about what the host can prove:
 *
 *  1. STATIC (always): the Dockerfile satisfies the workflow's non-negotiables —
 *     exact base-image versions, non-root runtime, no secrets/env files copied in,
 *     health check present, production-only dependency install, frozen lockfile.
 *
 *  2. RUNTIME (only when a Docker daemon is reachable): build the image, then
 *     verify non-root execution, a startable container, the health endpoint, and
 *     that no credential-shaped content exists in the image layers.
 *
 * Exit 0 = all executed checks passed; 1 = a check failed; 3 = runtime checks
 * skipped because no Docker daemon is available (reported, never silently green).
 */
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

// `--runtime-only` is used by CI after it has already built the image.
const runtimeOnly = process.argv.includes('--runtime-only')
const dockerfile = readFileSync(new URL('../Dockerfile', import.meta.url), 'utf8')
const failures: string[] = []
const BUILD_REQUIRED = !runtimeOnly
const notes: string[] = []

function require(condition: boolean, message: string): void {
  if (!condition) failures.push(message)
}

// ---- static checks (skipped with --runtime-only) -------------------------
function runStaticChecks(): void {
  const fromLines = [...dockerfile.matchAll(/^FROM\s+(\S+)/gm)].map((match) => match[1] ?? '')
  require(fromLines.length > 0, 'Dockerfile has no FROM instruction')

  const defaultBase = /^ARG NODE_IMAGE=(.+)$/m.exec(dockerfile)?.[1]?.trim()
  require(Boolean(defaultBase), 'NODE_IMAGE build arg with an exact version must be declared')
  if (defaultBase) {
    // Exact version tag (not `latest`, not a bare major) or a digest.
    require(/^node:\d+\.\d+\.\d+-/.test(defaultBase) ||
      /@sha256:[0-9a-f]{64}$/.test(defaultBase), `base image "${defaultBase}" is not an exact version or a digest`)
  }
  for (const image of fromLines) {
    if (image.startsWith('${')) continue
    require(!/:latest$/.test(image), `base image "${image}" must not use :latest`)
  }

  require(/^USER\s+(?!root)\d+/m.test(dockerfile), 'runtime stage must switch to a numeric non-root USER')
  require(/^HEALTHCHECK\s/m.test(dockerfile), 'Dockerfile must define a HEALTHCHECK')
  require(/--frozen-lockfile/.test(dockerfile), 'dependency install must use --frozen-lockfile')
  require(/--prod\b/.test(dockerfile), 'runtime image must install production dependencies only')
  require(!/COPY\s+\.\s+\.\s*$/m.test(dockerfile) ||
    /AS build/.test(dockerfile), 'final stage must not copy the whole context')
  require(!/COPY\s+[^\n]*\.env/.test(dockerfile), 'Dockerfile must never copy .env files')
  require(!/ARG\s+\w*(SECRET|TOKEN|PASSWORD|KEY)/i.test(dockerfile), 'Dockerfile must not declare secret build args')
  require(!/--ignore-scripts(?!=false)/.test(dockerfile), 'build scripts must not be blanket-disabled')
}

if (!runtimeOnly) runStaticChecks()

// ---- runtime checks ------------------------------------------------------
function hasDocker(): boolean {
  try {
    execFileSync('docker', ['info'], { stdio: 'ignore', timeout: 20_000 })
    return true
  } catch {
    return false
  }
}

function run(args: string[], options: { input?: string; timeout?: number } = {}): string {
  return execFileSync('docker', args, {
    encoding: 'utf8',
    input: options.input,
    timeout: options.timeout ?? 600_000,
  })
}

const CREDENTIAL_PATTERNS = [
  /postgres(?:ql)?:\/\/[^\s:@/"]+:[^\s:@/"]{6,}@/,
  /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/,
  /AKIA[0-9A-Z]{16}/,
  /gh[pousr]_[A-Za-z0-9]{36,}/,
]

if (failures.length === 0 && hasDocker()) {
  const tag = process.env.DOREHAMI_IMAGE_TAG ?? `dorehami-app:check-${Date.now()}`
  try {
    if (BUILD_REQUIRED) run(['build', '--pull=false', '-t', tag, '.'], { timeout: 1_800_000 })
    const user = run(['image', 'inspect', '--format', '{{.Config.User}}', tag]).trim()
    require(user !== '' &&
      user !== 'root' &&
      !user.startsWith('0:'), `image runs as "${user || 'root'}" instead of a non-root user`)

    const containerId = run(['run', '-d', '--rm', '-p', '127.0.0.1::3000', '-e', 'NODE_ENV=production', tag]).trim()
    try {
      const portLine = run(['port', containerId, '3000/tcp']).trim()
      const port = portLine.split(':').pop()
      require(Boolean(port), 'could not resolve the published container port')
      const started = Date.now()
      let healthy = false
      while (Date.now() - started < 90_000) {
        try {
          const output = execFileSync('curl', ['-fsS', `http://127.0.0.1:${port}/api/health`], { encoding: 'utf8' })
          healthy = output.includes('"status":"ok"')
          if (healthy) break
        } catch {
          /* container still starting */
        }
        execFileSync('sleep', ['2'])
      }
      require(healthy, 'container did not answer /api/health')
    } finally {
      run(['stop', containerId])
    }

    // Layer scan: export the image filesystem and look for credential shapes.
    const exported = execFileSync('docker', ['save', tag], { maxBuffer: 1024 * 1024 * 1024 })
    const scanTarget = new URL('../.image-scan.tar', import.meta.url).pathname
    const { writeFileSync, rmSync, mkdirSync, existsSync } = await import('node:fs')
    writeFileSync(scanTarget, exported)
    try {
      const listing = execFileSync('tar', ['-tf', scanTarget], { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 })
      require(!/\.env(\.|$)/.test(listing), 'image contains .env files')
      require(!/\/\.git\//.test(listing), 'image contains .git metadata')
      require(!/\/node_modules\/\.pnpm\/.*typescript/.test(
        listing,
      ), 'image contains TypeScript tooling (dev dependency)')

      // Scan extracted application layer files for credential-shaped content.
      const extractDir = new URL('../.image-scan', import.meta.url).pathname
      mkdirSync(extractDir, { recursive: true })
      try {
        const layerEntries = listing.split('\n').filter((entry) => /layer\.tar$/.test(entry))
        for (const entry of layerEntries) {
          execFileSync('tar', ['-xf', scanTarget, '-C', extractDir, entry])
          const layerPath = `${extractDir}/${entry}`
          if (!existsSync(layerPath)) continue
          const layerListing = execFileSync('tar', ['-tf', layerPath], {
            encoding: 'utf8',
            maxBuffer: 256 * 1024 * 1024,
          })
          require(!/\.env(\.|$)/.test(layerListing), `layer ${entry} contains .env files`)
          const appFiles = layerListing
            .split('\n')
            .filter((file) => /^(app|etc)\/.*\.(json|js|mjs|ts|txt|yaml|yml|conf|sh)$/.test(file))
          for (const file of appFiles.slice(0, 400)) {
            let content = ''
            try {
              content = execFileSync('tar', ['-xOf', layerPath, file], {
                encoding: 'utf8',
                maxBuffer: 8 * 1024 * 1024,
              })
            } catch {
              continue
            }
            for (const pattern of CREDENTIAL_PATTERNS) {
              require(!pattern.test(content), `credential-shaped content in image file ${file}`)
            }
          }
        }
      } finally {
        rmSync(extractDir, { recursive: true, force: true })
      }
    } finally {
      rmSync(scanTarget, { force: true })
    }
    notes.push('runtime checks: image built, non-root, health OK, layer scan clean')
  } catch (error) {
    failures.push(`runtime image check failed: ${error instanceof Error ? error.message : String(error)}`)
  }
} else if (failures.length === 0) {
  notes.push('runtime checks SKIPPED: no Docker daemon on this host')
}

for (const note of notes) console.log(`note: ${note}`)
if (failures.length > 0) {
  console.error('Image checks failed:')
  for (const failure of failures) console.error(` - ${failure}`)
  process.exit(1)
}
console.log('Image checks passed (static).')
const staticOnly = process.argv.includes('--static-only')
if (notes.some((note) => note.includes('SKIPPED')) && !staticOnly) process.exit(3)
