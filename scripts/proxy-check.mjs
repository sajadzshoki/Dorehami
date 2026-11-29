#!/usr/bin/env node
/**
 * Static verification of the Nginx production edge and its Compose wiring.
 * This does NOT execute Nginx (the host has no nginx binary/daemon); it proves
 * the reviewed template contains the required behaviour and no known unsafe one.
 */
import { existsSync, readFileSync } from 'node:fs'
import YAML from 'yaml'

const ROOT = new URL('..', import.meta.url).pathname.replace(/\/$/, '')
const config = readFileSync(`${ROOT}/deploy/nginx/dorehami.conf.template`, 'utf8')
const compose = YAML.parse(readFileSync(`${ROOT}/compose.prod.yaml`, 'utf8'))
const proxy = compose.services?.proxy ?? {}
const results = []
const failures = []

function check(name, ok, detail = '') {
  results.push({ name, ok, detail })
  if (!ok) failures.push(name)
}

check('proxy template exists', existsSync(`${ROOT}/deploy/nginx/dorehami.conf.template`))
check(
  'only HTTP and HTTPS are published',
  JSON.stringify(proxy.ports) === JSON.stringify(['80:80', '443:443']),
  JSON.stringify(proxy.ports),
)
check('proxy waits for a healthy app', proxy.depends_on?.app?.condition === 'service_healthy')
check('proxy runs read-only', proxy.read_only === true)
check(
  'proxy drops all capabilities except bind',
  JSON.stringify(proxy.cap_drop) === JSON.stringify(['ALL']) &&
    JSON.stringify(proxy.cap_add) === JSON.stringify(['NET_BIND_SERVICE']),
)
check('proxy has a health check', Boolean(proxy.healthcheck?.test))
check('proxy is on the private network', (proxy.networks ?? []).includes('internal'))
check('proxy pins an exact Nginx version', /^nginx:\d+\.\d+\.\d+-alpine$/.test(proxy.image ?? ''), proxy.image)
check(
  'proxy config is mounted read-only',
  (proxy.volumes ?? []).some((v) => String(v).includes('dorehami.conf.template') && String(v).endsWith(':ro')),
)
check(
  'TLS certificate mount is read-only',
  (proxy.volumes ?? []).some((v) => String(v).includes('letsencrypt') && String(v).endsWith(':ro')),
)

check('HTTP server is declared', /listen 80;/.test(config))
check('HTTPS server is declared', /listen 443 ssl;/.test(config))
check('HTTP redirects to HTTPS', /return 301 https:\/\/\$host\$request_uri;/.test(config))
check('TLS 1.0/1.1 are disabled', /ssl_protocols TLSv1\.2 TLSv1\.3;/.test(config) && !/TLSv1(?!\.2|\.3)/.test(config))
check('HSTS is present', /Strict-Transport-Security/.test(config))
check('server tokens are disabled', /server_tokens off;/.test(config))
check('unknown hosts are rejected', /if \(\$host != \$\{DOMAIN\}\)/.test(config))
check('ACME webroot is present', /\.well-known\/acme-challenge/.test(config))
check('proxy health endpoint is local', /location = \/healthz/.test(config))
check('upstream is the app service', /server \$\{APP_UPSTREAM\}/.test(config))
check(
  'X-Forwarded-For is overwritten, not appended',
  /proxy_set_header X-Forwarded-For \$remote_addr;/.test(config) && !/\$proxy_add_x_forwarded_for/.test(config),
)
check('forwarded proto is HTTPS', /proxy_set_header X-Forwarded-Proto https;/.test(config))
check('Host is forwarded', /proxy_set_header Host \$host;/.test(config))
check('upload body cap is aligned', /client_max_body_size 6m;/.test(config))
check('access log is JSON', /log_format dorehami_json escape=json/.test(config))
check('access log excludes query strings', /"uri":"\$uri"/.test(config) && !/\$request_uri"\s*,\s*"/.test(config))
check('app port is not published by the proxy service', !(proxy.ports ?? []).some((p) => String(p).includes('3000')))

for (const result of results)
  console.log(`${result.ok ? 'PASS' : 'FAIL'}  ${result.name}${result.detail ? ` — ${result.detail}` : ''}`)
console.log(JSON.stringify({ checks: results.length, failed: failures.length }, null, 2))
process.exit(failures.length === 0 ? 0 : 1)
