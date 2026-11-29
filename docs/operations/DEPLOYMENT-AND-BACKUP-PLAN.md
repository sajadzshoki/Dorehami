# Deployment & Backup Plan — Dorehami (intended design; partially exercised in Phase 1 — see §1.1)

## 1. Topology (per ADR-0018/0002)
Single VPS, Docker Compose, official base images pinned by digest, per ADR-0018 as amended by founder decision D-01 (Phase 0.2): the production app image is built with a **conventional multi-stage Dockerfile (default, Option C)** — or, only if Phase 1 experiment E-1 shows it meeting every ADR-0018 criterion with equal-or-lower complexity, the retained Dockerfile-less OCI assembly (Option A). Either way, CI pushes by git SHA and production Compose pulls **by digest**. Fallback Option B (checksum-verified release tarball, bind-mounted read-only) applies only if both C and A fail E-1, with the failures recorded in ADR-0018. Nginx (official image, exact version pinned) terminates HTTPS → app → PostgreSQL + MinIO on a private Compose network with named volumes. DB/MinIO ports never published publicly; MinIO console disabled or bound to localhost/VPN only. Bind mounts are a dev-only mechanism and are forbidden for the production app artifact (except as the explicitly recorded Option B fallback).

## 1.1 What Phase 1 actually built and tested

| Element | State after Phase 1 | Where |
|---|---|---|
| Application Dockerfile (Option C) | **Implemented**; static checks pass. Image build/start **not yet verified** — no Docker daemon or registry access on the Phase 1 host; no CI job has run it yet (the workflow is written but could not be committed; see `IMAGE-WORKFLOW.md` §2) | `Dockerfile`, `docs/operations/IMAGE-WORKFLOW.md` |
| Compose infrastructure (PostgreSQL + MinIO) | Implemented; health checks, named volumes, loopback-only published ports. **Not executed here** (no Compose on the Phase 9 host) | `compose.yaml` |
| Production overlay (digest-pinned app, one-shot migrate, read-only rootfs) | Reference definition, not yet a tested deployment | `compose.prod.yaml` |
| Migration step with the same image | **Verified without Docker**: the one-shot command is `node scripts/db-migrate.mjs`, exercised directly | `docs/operations/MIGRATIONS.md` |
| Readiness before traffic | **Verified**: 200 only with DB reachable *and* migrations recorded; 503 when the DB is down | `server/api/ready.get.ts` |
| Rollback by digest | Designed; requires a registry and remains a deployment-phase drill (AC-P1 11) | `compose.prod.yaml` |
| Digest pinning of base images | **Open**: tags pinned exactly, digests must be captured on a networked host (procedure documented) | `IMAGE-WORKFLOW.md` §3 |

**No production deployment has been performed**, and none of the above is
evidence of a working VPS deployment.

## 2. Environments & configuration
Local dev (Compose, mock SMS allowed) · optional staging (same topology, fake data, real provider in sandbox/test mode if available) · production (real provider mandatory). All config via env (ENVIRONMENT-AND-SECRETS); startup validation gates deploys; health check endpoint (`/health`, no config values) wired to Compose healthchecks for app (after DB reachable), Postgres (`pg_isready`), MinIO readiness.

## 3. HTTPS & proxy guidance
Proxy obtains/renews TLS (certbot webroot/standalone; see `PRODUCTION-RUNBOOK.md`), redirects HTTP→HTTPS, sets/forwards security headers per SECURITY-BASELINE §1, caps request body size (aligned with upload limits), and forwards client IP via trusted headers consumed by rate limiting. Because those headers are spoofable, the app ignores `x-forwarded-for` unless **`TRUST_PROXY_HEADERS=true`**; set it only on the app container behind the proxy, never when the app port is reachable directly. `compose.prod.yaml` sets it for the bundled Nginx topology, whose template overwrites `X-Forwarded-For` with `$remote_addr`.

Release builds must pass the base Node image **by digest** as the Dockerfile build argument:

```bash
docker build --build-arg NODE_IMAGE=node:24.22.3-alpine3.24@sha256:<digest> -t dorehami-app:<sha> .
```

The Dockerfile's tag-only default exists solely for local/static checks; a floating or tag-only base image is not a release artifact.

## 4. Release procedure (Phase 9 runbook skeleton)
Pin image versions → run CI (tests, `pnpm scan:secrets`, `pnpm scan:artifacts`, `pnpm proxy:check`, `pnpm backup:drill`) → backup (§5) → run migrations forward (ADR-0004) → roll app by digest → `node scripts/smoke-test.mjs` (public pages, readiness, CSP, crawler contract) and one authorized OTP/registration where the provider permits → monitor error/OTP-spend alerts. Rollback = previous image **digest**, not a rebuild; schema is forward-only, so rollback relies on expand/contract compatibility (ADR-0004).

## 5. Backup & restore
- **PostgreSQL:** scheduled `pg_dump` (custom format) from a sidecar/cron on the host, Provisional daily full + WAL/binlog strategy decided in Phase 9 by data volume; retention Provisional 7 daily + 4 weekly, encrypted at rest, one copy off-VPS.
- **MinIO:** bucket replication or `mc mirror` of both buckets on the same schedule (media metadata in PG ties to object keys — backups taken consistently, PG first).
- **Config:** Compose/env files (secrets stored in the team's secret store, not Git) inventoried in the runbook.
- **Restore drill:** mandatory before launch and quarterly (Provisional): restore into a scratch stack, run smoke suite, record duration in PROJECT-STATUS. Untested backups are assumed broken.
- RPO/RTO: Provisional RPO 24h / RTO 4h for MVP; tighten only with measured need.

## 6. Updates & maintenance
Monthly pinned-image patch review (security advisories for Node/PostgreSQL/MinIO/proxy), staged on staging first; OS unattended security updates on the VPS host; dependency audit in CI (ADR-0017 gates). Schedule `pnpm accounts:maintain` at least daily with the production `DATABASE_URL` (see ENVIRONMENT-AND-SECRETS §Account retention job); without it, accounts stay in `deletion_pending` past the 30-day promise. No secrets in Git at any point (T-19 checks in CI and pre-deploy).

## 7. Monitoring (minimal, privacy-conscious)
Uptime + health, error rate, OTP request/spend vs budget alert (T-13), disk/volume growth, backup success alerts. No third-party analytics on authenticated pages (Baseline §9).


## 8. Phase 9 — production readiness as built (2026-10-14)

**Status: implemented and partially verified; not deployed.** The host had no
Docker daemon, registry, public DNS or MinIO daemon. Commands below were run where
possible; every unexecuted item is marked, not inferred.

| Element | As built | Evidence |
|---|---|---|
| Production image | Multi-stage Dockerfile, non-root UID 10001, read-only runtime, health check, exact Node tag, digest build arg. OCI artifact assembled without a daemon. | `pnpm image:build`, `image:verify` **15/15** incl. own CMD serving `/api/health` + `/api/ready`; two builds produced identical `sha256:3ebc0de4…`. Container start under a kernel namespace remains **blocked**. |
| Production Compose | `compose.prod.yaml`: digest-pinned app, one-shot migrate, Nginx edge, MinIO console off, resource/log limits, health dependencies. Schema-valid. | `compose-check --schema` **42/42**; `docker compose config/up` **blocked**. |
| Reverse proxy / HTTPS | `deploy/nginx/dorehami.conf.template`: HTTP→HTTPS, TLS 1.2/1.3, HSTS, ACME webroot, unknown-host reject, overwritten `X-Forwarded-For`, CSP left to the app, JSON access log without query strings. | `proxy:check` **27/27**; `nginx -t` and a live TLS handshake **blocked**. |
| PostgreSQL persistence | Named `postgres-data` volume; health check; loopback-only host port; backup scripts. | Volume definition verified statically; container recreation **not executed**. |
| MinIO persistence/privacy | Named `minio-data` volume; console disabled; app creates a private bucket; `minio-check.mjs` asserts no anonymous policy. | Static + script present; live bucket check **blocked** (no MinIO daemon). |
| Migrations | One-shot `migrate` with the same image; advisory lock; transactional Drizzle migrator. | Fresh PG 18.6 applied 6 migrations; second run `6 → 6` (idempotent); failure drill from Phase 8 remains green. |
| Backup / restore | `scripts/db-backup.sh` (custom dump, read-back, checksum, optional age, retention) and `scripts/db-restore.sh` (checksum, confirmation, single transaction). | `pnpm backup:drill` **8/8**: marker row, 33 tables and 6 migration rows restored; tampered dump rejected. Production destination/encryption/key custody **not executed**. |
| Rollback by digest | `pnpm deploy:drill` publishes two releases, deploys both, rolls back to v1's digest. | **16/16** pass; non-root at each step; migration bookkeeping unchanged. Real Compose/registry pull **blocked**. |
| Release identity | `scripts/release-manifest.mjs` binds image digest, git commit, latest migration and dirty state; Compose refuses an empty digest. | Manifest generated and verified locally. The local digest is from a dirty tree and is **not** a release artifact. |
| Health/readiness/smoke | `/api/health`, `/api/ready`, `scripts/smoke-test.mjs` (18 checks). | Production-mode build against PG 18.6: **18/18**, including CSP nonce and private cache headers. |
| Logging/monitoring | Pino JSON with redaction; bounded Docker logs; Nginx JSON access logs; alert set documented. | Log line observed; no monitoring provider/alert was configured or tested. |
| Secrets | `.env.production.example` names/placeholders only; production gate rejects mock providers; scans. | `scan:secrets`/`scan:artifacts` clean; filled env file/image layer scan not run. |
| CI | `CI-WORKFLOW.md` still holds the reviewed workflow; the session token cannot commit under `.github/workflows/`. | **Blocked by repository permission**, not by code. Release validation is available as local scripts. |

**Release blockers retained:** the `minio` dependency advisory (F8), no
kernel-namespace container run, no live MinIO/TLS/Compose deployment, no
browser/Lighthouse/axe run, and the unverified real Kavenegar/push delivery. The
project is therefore **not** claimed production-ready.
