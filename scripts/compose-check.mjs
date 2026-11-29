#!/usr/bin/env node
/**
 * Compose verification that does not require a container runtime.
 *
 *   node scripts/compose-check.mjs            structural + semantic checks
 *   node scripts/compose-check.mjs --schema   additionally validate against the
 *                                             official Compose Specification
 *                                             (set COMPOSE_SCHEMA to a local file
 *                                             or leave it to fetch from GitHub)
 *
 * What this proves: the files parse, merge with the intended precedence, define
 * health checks and named volumes, expose only loopback ports, pin the app image
 * by digest in production, run migrations as a one-shot with the same image, and
 * drop privileges. What it cannot prove: that containers actually start, that
 * volumes survive `down`/`up`, or that a rollback works — those need a Docker
 * daemon and are reported as blocked, never inferred.
 */
import { readFileSync, existsSync } from 'node:fs'
import YAML from 'yaml'

const ROOT = new URL('..', import.meta.url).pathname.replace(/\/$/, '')
const failures = []
const results = []
const notes = []

function record(name, ok, detail) {
  results.push({ name, ok, detail })
  if (!ok) failures.push(`${name}: ${detail}`)
}

const base = YAML.parse(readFileSync(`${ROOT}/compose.yaml`, 'utf8'))
const overlay = YAML.parse(readFileSync(`${ROOT}/compose.prod.yaml`, 'utf8'))

// The overlay uses YAML merge keys for the shared app definition; expand them so
// the checks see the same effective service definition Compose would.
function expand(service, depth = 0) {
  if (!service || depth > 5) return service ?? {}
  const { '<<': merge, ...rest } = service
  if (!merge) return rest
  // A single merge source is the common case; a list applies in order (YAML 1.1).
  const sources = Array.isArray(merge) ? merge : [merge]
  const merged = Object.assign({}, ...sources.map((source) => expand(source, depth + 1)))
  // Compose merges *maps* key by key (the `environment` here must not replace the
  // anchor's), so nested plain objects are merged one level deep.
  const result = { ...merged, ...rest }
  for (const key of Object.keys(rest)) {
    const base = merged[key]
    const override = rest[key]
    if (
      base &&
      override &&
      typeof base === 'object' &&
      typeof override === 'object' &&
      !Array.isArray(base) &&
      !Array.isArray(override)
    ) {
      result[key] = { ...base, ...override }
    }
  }
  return result
}

record('compose.yaml parses', Boolean(base?.services), Object.keys(base?.services ?? {}).join(', '))
record('compose.prod.yaml parses', Boolean(overlay?.services), Object.keys(overlay?.services ?? {}).join(', '))

const pub = base.services?.postgres
const minio = base.services?.minio

record(
  'PostgreSQL service has a named volume',
  pub?.volumes?.some((entry) => String(entry).includes('postgres-data')),
  JSON.stringify(pub?.volumes),
)
record(
  'MinIO service has a named volume',
  minio?.volumes?.some((entry) => String(entry).includes('minio-data')),
  JSON.stringify(minio?.volumes),
)
record('PostgreSQL defines a health check', Boolean(pub?.healthcheck?.test), JSON.stringify(pub?.healthcheck?.test))
record('MinIO defines a health check', Boolean(minio?.healthcheck?.test), JSON.stringify(minio?.healthcheck?.test))
record(
  'volumes are declared at the top level',
  Boolean(base.volumes?.['postgres-data'] === null || base.volumes?.['postgres-data'] !== undefined),
  Object.keys(base.volumes ?? {}).join(', '),
)

const publishedPorts = [...(pub?.ports ?? []), ...(minio?.ports ?? [])].map(String)
record(
  'infrastructure ports are published on loopback only',
  publishedPorts.length > 0 && publishedPorts.every((entry) => entry.startsWith('127.0.0.1:')),
  publishedPorts.join(' | '),
)
record(
  'secrets are required from the environment (no defaults)',
  /POSTGRES_PASSWORD:\?/.test(readFileSync(`${ROOT}/compose.yaml`, 'utf8')) &&
    /MINIO_ROOT_PASSWORD:\?/.test(readFileSync(`${ROOT}/compose.yaml`, 'utf8')),
  'POSTGRES_PASSWORD / MINIO_ROOT_PASSWORD use :? ',
)

const app = expand(overlay.services?.app)
const migrate = expand(overlay.services?.migrate)

record('production app service exists', Boolean(app?.image), app?.image ?? 'missing')
record(
  'app image is pinned by digest, not a tag',
  /@\$\{APP_IMAGE_DIGEST:\?[^}]+\}$/.test(app?.image ?? ''),
  app?.image ?? '',
)
record('migrations run as a separate one-shot service', migrate?.restart === 'no', `restart=${migrate?.restart}`)
record(
  'migration service uses the same image as the app',
  migrate?.image === app?.image,
  `${migrate?.image} vs ${app?.image}`,
)
record(
  'migration service runs the image migration runner',
  JSON.stringify(migrate?.command) === JSON.stringify(['node', 'scripts/db-migrate.mjs']),
  JSON.stringify(migrate?.command),
)
record('app root filesystem is read-only', app?.read_only === true, String(app?.read_only))
record('app drops all capabilities', (app?.cap_drop ?? []).includes('ALL'), JSON.stringify(app?.cap_drop))
record(
  'app sets no-new-privileges',
  (app?.security_opt ?? []).includes('no-new-privileges:true'),
  JSON.stringify(app?.security_opt),
)
record(
  'app waits for a healthy database',
  JSON.stringify(app?.depends_on?.postgres) === JSON.stringify({ condition: 'service_healthy' }),
  JSON.stringify(app?.depends_on),
)
record('app is not published on a host port', !app?.ports, JSON.stringify(app?.ports ?? []))
record(
  'app health check targets readiness',
  String(app?.healthcheck?.test ?? '').includes('/api/ready'),
  JSON.stringify(app?.healthcheck?.test),
)
record(
  'app health check has a start period',
  Number(app?.healthcheck?.start_period ?? 0) > 0 || Boolean(app?.healthcheck?.start_period),
  app?.healthcheck?.start_period,
)

// Environment names only — values must come from the deployment host.
const envKeys = Object.keys(app?.environment ?? {})
const requiredEnv = [
  'APP_BASE_URL',
  'DATABASE_URL',
  'SESSION_SECRET',
  'SMS_PROVIDER',
  'KAVENEGAR_API_KEY',
  'KAVENEGAR_SENDER',
  'MINIO_ENDPOINT',
  'MINIO_ACCESS_KEY',
  'MINIO_SECRET_KEY',
]
record(
  'app environment is deployment-supplied',
  requiredEnv.every((key) => envKeys.includes(key)),
  `missing: ${requiredEnv.filter((key) => !envKeys.includes(key)).join(', ') || 'none'}`,
)
record(
  'production auth/media env is explicit',
  app?.environment?.MEDIA_DRIVER === 'minio' && app?.environment?.NODE_ENV === 'production',
  `NODE_ENV=${app?.environment?.NODE_ENV} MEDIA_DRIVER=${app?.environment?.MEDIA_DRIVER}`,
)
const literalSecrets = Object.entries(app?.environment ?? {}).filter(
  ([key, value]) => /PASSWORD|SECRET|TOKEN|KEY/i.test(key) && typeof value === 'string' && !value.includes('$'),
)
record(
  'no literal secret values in the app environment',
  literalSecrets.length === 0,
  literalSecrets.map(([key]) => key).join(', ') || 'none',
)

// Project name must match so both files can be combined.
record(
  'infrastructure is on a private network',
  (pub?.networks ?? []).includes('internal') && (minio?.networks ?? []).includes('internal'),
  JSON.stringify([...(pub?.networks ?? []), ...(minio?.networks ?? [])]),
)
record(
  'application joins the private network',
  (app?.networks ?? []).includes('internal'),
  JSON.stringify(app?.networks),
)
record('both files declare the same project name', base.name === overlay.name, `${base.name} vs ${overlay.name}`)
// ---------------------------------------------------------------- edge and ops
const proxy = overlay.services?.proxy ?? {}
record('public edge service exists', Boolean(proxy.image), String(proxy.image ?? 'missing'))
record(
  'edge publishes only HTTP/HTTPS',
  JSON.stringify(proxy.ports) === JSON.stringify(['80:80', '443:443']),
  JSON.stringify(proxy.ports ?? []),
)
record(
  'edge waits for application readiness',
  proxy.depends_on?.app?.condition === 'service_healthy',
  JSON.stringify(proxy.depends_on ?? {}),
)
record('edge is read-only', proxy.read_only === true, String(proxy.read_only))
record(
  'edge drops capabilities except NET_BIND_SERVICE',
  JSON.stringify(proxy.cap_drop) === JSON.stringify(['ALL']) &&
    JSON.stringify(proxy.cap_add) === JSON.stringify(['NET_BIND_SERVICE']),
  `${JSON.stringify(proxy.cap_drop)} + ${JSON.stringify(proxy.cap_add)}`,
)
record('edge has a health check', Boolean(proxy.healthcheck?.test), JSON.stringify(proxy.healthcheck?.test))
record('edge joins the private network', (proxy.networks ?? []).includes('internal'), JSON.stringify(proxy.networks))
record(
  'edge template and TLS mounts are read-only',
  (proxy.volumes ?? []).every((volume) => String(volume).endsWith(':ro')),
  JSON.stringify(proxy.volumes ?? []),
)
record(
  'application waits for MinIO as well as PostgreSQL',
  JSON.stringify(app?.depends_on?.minio) === JSON.stringify({ condition: 'service_healthy' }),
  JSON.stringify(app?.depends_on ?? {}),
)
record(
  'MinIO browser console is disabled in production',
  overlay.services?.minio?.environment?.MINIO_BROWSER === 'off',
  String(overlay.services?.minio?.environment?.MINIO_BROWSER ?? 'missing'),
)
const effectiveServices = {
  app,
  proxy: overlay.services?.proxy,
  postgres: overlay.services?.postgres,
  minio: overlay.services?.minio,
}
const limited = Object.values(effectiveServices).every(
  (service) => Boolean(service?.mem_limit) && Boolean(service?.cpus),
)
record('every long-running service has CPU/memory limits', limited, 'app, proxy, postgres, minio')
record(
  'every long-running service uses bounded JSON logs',
  Object.values(effectiveServices).every(
    (service) => service?.logging?.driver === 'json-file' && Boolean(service?.logging?.options?.['max-size']),
  ),
  'json-file + max-size',
)
record(
  'application and edge restart automatically',
  app?.restart === 'unless-stopped' && proxy.restart === 'unless-stopped',
  `${app?.restart}/${proxy.restart}`,
)

// Optional schema validation against the public Compose Specification.
if (process.argv.includes('--schema')) {
  const schemaPath = process.env.COMPOSE_SCHEMA ?? '/tmp/compose-schema.json'
  if (!existsSync(schemaPath)) {
    notes.push(`schema validation skipped: ${schemaPath} not found (set COMPOSE_SCHEMA)`)
  } else {
    const { default: Ajv2020 } = await import('ajv/dist/2020.js')
    const schema = JSON.parse(readFileSync(schemaPath, 'utf8'))
    // The Compose Specification schema is draft 2020-12.
    const ajv = new Ajv2020({ allErrors: true, strict: false })
    const validate = ajv.compile(schema)
    for (const [file, doc] of [
      ['compose.yaml', base],
      [
        'compose.prod.yaml',
        {
          ...overlay,
          services: Object.fromEntries(
            Object.entries(overlay.services ?? {}).map(([key, value]) => [key, expand(value)]),
          ),
        },
      ],
    ]) {
      const ok = validate(doc)
      record(
        `${file} validates against the Compose Specification`,
        ok,
        ok
          ? 'schema-valid'
          : (validate.errors ?? [])
              .slice(0, 3)
              .map((error) => `${error.instancePath} ${error.message}`)
              .join('; '),
      )
    }
  }
}

for (const result of results)
  console.log(`${result.ok ? 'PASS' : 'FAIL'}  ${result.name}${result.detail ? ` — ${result.detail}` : ''}`)
for (const note of notes) console.log(`note: ${note}`)
console.log(JSON.stringify({ checks: results.length, failed: failures.length }, null, 2))
process.exit(failures.length === 0 ? 0 : 1)
