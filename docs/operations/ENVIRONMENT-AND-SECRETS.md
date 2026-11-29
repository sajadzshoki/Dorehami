# Environment & Secrets — Dorehami

Names and behavior only — **no real values anywhere in this repository**.
Phase 1 created `.env.example` (names + dummy placeholders) and
`server/utils/config.ts`, the single validated boundary: no other file reads
`process.env` for settings. Production boot fails fast, naming missing/invalid
required variables (never printing values); mock providers are rejected when
`NODE_ENV=production`. `.env.example` holds only the variables that exist today;
the remaining rows below are planned and are added when their feature lands.

**Phase 3 note.** Authentication added `SESSION_SECRET`, the SMS provider pair and
the policy knobs below; all are documented in `.env.example` now. Outside
production a missing `SESSION_SECRET` does not invent one — the auth routes answer
`503 SERVICE_UNAVAILABLE` and the rest of the app keeps running. In development
`SMS_PROVIDER` may be unset or `mock`; asking for `kavenegar` without an API key
fails honestly instead of silently using the mock.

| Variable | Purpose | Required | Sensitivity | If missing/invalid |
|---|---|---|---|---|
| `NODE_ENV` | `development`/`test`/`production` mode switch | yes | low | default `development` locally; Compose sets explicitly |
| `APP_BASE_URL` | Canonical public origin (links, ICS, canonical URLs) | prod: yes | low | prod boot fails (links/SEO would be wrong) |
| `DATABASE_URL` | PostgreSQL connection for the app and migrations | yes (prod, dev/test once a DB is used) | **secret** | prod boot fails; dev warns and readiness stays 503 |
| `DATABASE_SSL` | `true` when the database requires TLS | no | low | default `false`; set `true` for managed/hosted PostgreSQL |
| `DATABASE_SSL_CA_PATH` | Path to a mounted PEM CA bundle (never inline certificate contents) | when private CA | low | connection fails with a TLS error |
| `DATABASE_POOL_MAX` | Connection-pool size, 1–100 | no | low | default `10`; invalid values fail validation |
| `DB_MIGRATION_URL` | Privileged connection for migrations, if separated (**open decision**, not implemented) | optional | **secret** | migrations unavailable; app still boots |
| `SESSION_SECRET` | Server pepper for OTP codes, session-token hashes, IP/rate-limit hashes and the deletion re-auth marker (ADR-0005). ≥32 characters; never derived from another value | **prod: yes**; dev/test: optional | **secret** | prod boot fails (startup severity); dev keeps running but every auth route answers `503 SERVICE_UNAVAILABLE`. Rotating it invalidates all sessions and pending OTPs (users sign in again — accepted, documented consequence) |
| `SMS_PROVIDER` | `kavenegar` \| `mock` | **prod: yes** (only `kavenegar`); dev/test: optional (unset → mock) | low | prod boot fails if unset or `mock`; dev: a requested `kavenegar` without a key answers `503` rather than falling back to mock |
| `KAVENEGAR_API_KEY` | Kavenegar credential, sent in the request path (never logged) | when provider=kavenegar | **secret** | prod boot fails; a send failure surfaces as `502 PROVIDER_UNAVAILABLE` (never a fake success) |
| `KAVENEGAR_SENDER` | Sender line/number for the provider account | recommended when provider=kavenegar | low | sent empty; the provider rejects or uses the account default, surfaced as `502 PROVIDER_UNAVAILABLE` |
| `OTP_TTL_SECONDS`, `OTP_MAX_ATTEMPTS`, `OTP_RESEND_COOLDOWN_SECONDS` | OTP policy: TTL (60–900, default 300), attempts (1–10, default 5), resend cooldown (0–600, default 60) | no | low | safe defaults used; out-of-range values fail validation (runtime severity) |
| `OTP_MAX_PER_PHONE_PER_HOUR`, `OTP_MAX_PER_IP_PER_HOUR` | OTP request budget per phone / per IP within the rate window (defaults 5 / 20) | no | low | defaults used; exceeding them → `429 RATE_LIMITED` (or `OTP_COOLDOWN` for the resend window) |
| `RATE_LIMIT_WINDOW_SECONDS` | Window for OTP and password-login limits (60–86400, default 3600) | no | low | default used |
| `SESSION_IDLE_DAYS`, `SESSION_ABSOLUTE_DAYS` | Sliding idle and absolute session lifetimes (defaults 30 / 90) | no | low | defaults used; idle must not exceed absolute (production validation) |
| `MEDIA_DRIVER`, `MINIO_ENDPOINT`, `MINIO_PORT`, `MINIO_USE_SSL`, `MINIO_ACCESS_KEY`, `MINIO_SECRET_KEY`, `MINIO_BUCKET` | Object storage (ADR-0011); `MEDIA_DRIVER` must be `minio` in production (`memory` is rejected at boot) | yes (media features) | keys **secret** | boot fails in prod without the MinIO settings; uploads answer an honest error in dev |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Web Push (Phase 6). Generate once per deployment with `node -e "console.log(require('web-push').generateVAPIDKeys())"`; subject must be `mailto:` or `https://` | push feature only; all three together | private key **secret**; public key is served by `GET /api/v1/push/config` | push disabled (feature-flagged off), rest of app unaffected. Half a pair or keys without a subject fail validation in every environment |
| `PUSH_DISPATCH_INTERVAL_SECONDS`, `PUSH_MAX_ATTEMPTS`, `PUSH_TTL_SECONDS` | Outbox worker cadence (5–300, default 30), attempt budget (1–10, default 3) and push-service TTL (60–86400, default 3600) | no | low | defaults used |
| `AUDIT/LOG_LEVEL` (`LOG_LEVEL`) | Log verbosity | no | low | default `info`; `debug` forbidden in production |
| `TRUST_PROXY_HEADERS` | Honour `x-forwarded-for` for rate-limit keys. `true` only behind a proxy that **overwrites** the header; production Compose defaults it to `true` | no | medium | default `false`: the socket address is used, so a direct client cannot choose its limiter identity |
| `DEFAULT_LOCALE` | Entry-locale default (D-09) | no | low | `fa` default |
| `DEFAULT_TIMEZONE` | Fallback display timezone | no | low | `Asia/Tehran` default |
| `APP_IMAGE_DIGEST` | Digest of the production app image built by the ADR-0018 selected workflow (standard Dockerfile by default, Option C); deploys pin by digest, never a floating tag | prod: yes | low | deploy tooling refuses to proceed (T-24) |
| `REGISTRY` / registry credentials | Where CI pushes and the VPS pulls the app image (e.g. GHCR) | prod CI/deploy: yes | credentials **secret** | build/deploy fails explicitly; no fallback to local unpinned builds |

**Web Push runbook (Phase 6).** Push is optional and off when the three VAPID
values are absent; in-app notifications are unaffected. The private key is never
logged or returned. If the key pair is rotated, existing browser subscriptions are
invalidated by the push service: clients re-subscribe on the next visit (permission
already granted) or the user presses the browser switch again. Deleting a
subscription row or receiving 404/410 revokes it permanently. The worker runs
in-process, so scaling to multiple app containers later needs either one designated
worker or `FOR UPDATE SKIP LOCKED` coordination (already used) with an eye on total
provider throughput. `last_error` stores only a short code, never a provider body.

Rules: secrets via env or Docker secret files outside Git; never in Compose files committed with real values, never in images, never logged; rotation = update env + restart + (for `SESSION_SECRET`) forced session invalidation (all users re-login — accepted, documented consequence); CI scans for accidental secrets (T-19).


## Account retention job

Account deletion is a two-step process by design:

1. `DELETE /api/v1/me/account` immediately blocks login, revokes sessions and push
   subscriptions, cancels future registrations and removes the public organizer
   identity.
2. `pnpm accounts:maintain` anonymizes accounts whose `deletion_requested_at` is
   older than 30 days (clears phone/password/profile/interests, releases the
   phone) and sweeps expired sessions and rate-limit windows.

Run step 2 from the deployment scheduler at least daily, with the same
`DATABASE_URL` and `SESSION_SECRET` as the app. It exits non-zero on failure and is
idempotent. This repository does not run a scheduler itself, so an unscheduled
deployment keeps accounts in `deletion_pending` — a recorded operational gap, not
an implied guarantee.

## Production environment file (Phase 9)

`.env.production.example` is the complete, **placeholder-only** template for the
Compose deployment. On the host:

```bash
install -m 0600 /dev/null /srv/dorehami/.env.production
# fill from the secret store; never copy a filled file back into Git or an image
docker compose --env-file .env.production -f compose.yaml -f compose.prod.yaml config
```

Additional production-only names:

| Variable | Purpose | Notes |
|---|---|---|
| `DOMAIN` | TLS hostname and Nginx `server_name` / certificate path | DNS A/AAAA must point at the host; no scheme or path |
| `APP_IMAGE_REPOSITORY` | Registry path before `/app` | e.g. `ghcr.io/org/dorehami` |
| `APP_IMAGE_DIGEST` | `sha256:` digest from the registry | Compose interpolation fails if unset; never a tag |
| `POSTGRES_USER` / `POSTGRES_PASSWORD` / `POSTGRES_DB` | PostgreSQL bootstrap | Password also appears URL-encoded in `DATABASE_URL` |
| `MINIO_ROOT_USER` / `MINIO_ROOT_PASSWORD` | MinIO server root | Secrets; not passed to the browser |
| `MINIO_ACCESS_KEY` / `MINIO_SECRET_KEY` | Credentials the app uses | For the MVP they may equal root; a scoped service account is preferred |
| `DATABASE_URL` | In-Compose DSN, host `postgres` | Internal network only; not published publicly |
| `APP_BASE_URL` | Canonical `https://${DOMAIN}` | Must match Nginx host and certificate |
| `TRUST_PROXY_HEADERS` | `true` behind the bundled Nginx | Nginx overwrites `X-Forwarded-For` with `$remote_addr` |

The Nginx service also receives `APP_UPSTREAM=app:3000`; it is fixed in
`compose.prod.yaml`. The proxy itself has no application secrets.

Secret handling rules for this phase: the env file is mode `0600`, owned by the
deploy user, excluded by `.gitignore`, never copied into an image (`Dockerfile`
copies only `.output`, production `node_modules`, migrations and two runner
scripts), never logged, and never included in the release manifest. `SESSION_SECRET`
rotation invalidates all sessions and pending OTPs; rotating the MinIO keys
requires restarting the app and the MinIO-dependent checks. Kavenegar and VAPID
rotation is documented in the runbook.

## Development login and sample data (Phase 10)

These variables exist only for local development and are **server-only**.

| Variable | Default | Behavior |
|---|---|---|
| `DEV_AUTH_MOCK` | `false` | Explicit opt-in to the fixed local OTP. Must be `true` for `DEV_OTP_CODE` to be accepted. |
| `DEV_OTP_CODE` | unset | Exactly six digits. Used as the OTP challenge code when all development conditions hold. |
| `DEV_MOCK_DATA` | `false` | Shows the development-data badge and is set by `pnpm dev:mock`; the sample rows live in the local database. |
| `DEV_DEMO_PHONE` | unset | Optional number shown by the login hint. `pnpm dev:mock` uses the seeded organizer, `09120000001`. |

The bypass is enabled only when **all** of the following are true:

1. `NODE_ENV=development`;
2. `DEV_AUTH_MOCK=true`;
3. `SMS_PROVIDER=mock`;
4. `DEV_OTP_CODE` is a six-digit string.

When enabled, `requestOtp` stores the configured code in the same hashed,
expiring, single-use challenge row as a random code. Verification still goes
through `verifyOtp`, rate limits, expiry, attempt budgets and session issuance.
There is no alternate login endpoint and no client-side authorization decision.

`GET /api/dev/status` returns the hint (including the code) only in development
and with the bypass active; it returns `404` in every other environment. The code
is **not** in `runtimeConfig.public`, `.output` client bundles, logs or the
production environment template.

Production fails at boot if `DEV_AUTH_MOCK`, `DEV_OTP_CODE` or `DEV_MOCK_DATA`
is set, even if a local `.env` was copied by mistake. Unit and integration tests
cover that rejection and the development flow.

### Sample data

`pnpm dev:mock` applies migrations and runs the idempotent `scripts/seed-dev.mjs`
against the **local** `DATABASE_URL`, then starts Nuxt. It creates sample events,
communities, profiles and posts with realistic Persian copy. It refuses to run
with `NODE_ENV=production`, uses insert-by-slug semantics so existing records are
not overwritten, and never runs inside the application request path. There is no
fake API: pages read the same endpoints and database as always. To return to a
clean database, point `DATABASE_URL` at a disposable local database; do not run
destructive SQL against a shared database.
