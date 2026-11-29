# Monitoring and Logging — Dorehami

## 1. Structured application logs

The app writes one JSON line per event with pino (`server/utils/logger.ts`):

```json
{"level":30,"time":1795950357318,"service":"dorehami","env":"production","event":"config.validated","environment":"production","msg":"configuration validated"}
```

- `LOG_LEVEL` defaults to `info`; `debug` is rejected in production.
- Redaction covers authorization/cookie headers, password, token, secret, OTP,
  phone and `DATABASE_URL` (including nested paths). A careless log call cannot
  print those values.
- Provider errors are short codes, never response bodies.
- Docker captures stdout/stderr with bounded `json-file` rotation (10 MB × 5 per
  service, configured in `compose.prod.yaml`).

Query examples:

```bash
docker compose logs --since=1h app | jq -c 'select(.level >= 40)'
docker compose logs --since=1h app | jq -r 'select(.event=="auth.otp.requested") | .time' | wc -l
```

Do not log request bodies or query strings. The Nginx access log intentionally
uses `$uri` (no query string) because signed media URLs carry a credential.

## 2. Nginx access logs

JSON on stdout:

```json
{"time":"...","remote_addr":"203.0.113.10","method":"GET","uri":"/fa","status":200,"request_time":0.042,"upstream_time":"0.040","request_id":"..."}
```

`request_id` is the app's `x-request-id`, so a user report can be matched to one
redacted app log line. Health checks are excluded.

## 3. Health and readiness

| Endpoint | Meaning | Use |
|---|---|---|
| `/api/health` | process alive; no DB/config values | container liveness + uptime monitor |
| `/api/ready` | DB reachable **and** migrations recorded | Compose health check; gate before traffic |
| `/healthz` (proxy) | Nginx process only | proxy health check |

Docker health checks mark the app healthy only after readiness; the proxy starts
after the app is healthy. `depends_on` conditions are configured for PostgreSQL,
MinIO and the app.

## 4. Minimum alert set

| Alert | Signal | Threshold / action |
|---|---|---|
| Site down | external probe `/api/health` | 3 consecutive failures, 2 min |
| Not ready | external/internal `/api/ready` | any 2 min; check DB/migrations |
| 5xx rate | Nginx JSON `status >= 500` | > 1% for 5 min |
| OTP spend | count of `auth.otp.requested` × provider price | daily budget; alert at 80%/100% |
| Backup age | newest dump mtime | > 26 h |
| Backup failure | backup job exit code/file count | any failure |
| Disk | host filesystem | > 80% warn, > 90% page |
| TLS expiry | certificate notAfter | < 21 days |
| MinIO health | `/minio/health/live` (private probe) | 2 min |

No third-party analytics on authenticated pages. Uptime probes must not send
cookies or include query tokens. Keep access-log retention short (for example 14
days) and restrict who can read it; IP addresses are personal data.

## 5. What is not implemented

There is no Prometheus metric endpoint, no distributed tracing, no log shipper
and no alerting provider configured in this repository. The JSON logs, health
endpoints and recommended probes are the implemented surface. A production
deployment must connect them to its monitoring system and **test one alert**;
that was not possible in the Phase 9 sandbox.
