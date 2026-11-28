# Deployment & Backup Plan — Dorehami (intended design; partially exercised in Phase 1 — see §1.1)

## 1. Topology (per ADR-0018/0002)
Single VPS, Docker Compose, official base images pinned by digest, per ADR-0018 as amended by founder decision D-01 (Phase 0.2): the production app image is built with a **conventional multi-stage Dockerfile (default, Option C)** — or, only if Phase 1 experiment E-1 shows it meeting every ADR-0018 criterion with equal-or-lower complexity, the retained Dockerfile-less OCI assembly (Option A). Either way, CI pushes by git SHA and production Compose pulls **by digest**. Fallback Option B (checksum-verified release tarball, bind-mounted read-only) applies only if both C and A fail E-1, with the failures recorded in ADR-0018. Reverse proxy (official Caddy recommended) terminates HTTPS → app → PostgreSQL + MinIO on a private Compose network with named volumes. DB/MinIO ports never published publicly; MinIO console disabled or bound to localhost/VPN only. Bind mounts are a dev-only mechanism and are forbidden for the production app artifact (except as the explicitly recorded Option B fallback).

## 1.1 What Phase 1 actually built and tested

| Element | State after Phase 1 | Where |
|---|---|---|
| Application Dockerfile (Option C) | **Implemented**; static checks pass. Image build/start **not yet verified** — no Docker daemon or registry access on the Phase 1 host; no CI job has run it yet (the workflow is written but could not be committed; see `IMAGE-WORKFLOW.md` §2) | `Dockerfile`, `docs/operations/IMAGE-WORKFLOW.md` |
| Compose infrastructure (PostgreSQL + MinIO) | Implemented; health checks, named volumes, loopback-only published ports. **Not executed here** (no Compose on the Phase 1 host) | `compose.yaml` |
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
Proxy obtains/renews TLS (e.g. Caddy automatic HTTPS or certbot-managed certs with the chosen proxy), redirects HTTP→HTTPS, sets/forwards security headers per SECURITY-BASELINE §1, caps request body size (aligned with upload limits), and forwards client IP via trusted headers consumed by rate limiting. Because those headers are spoofable, the app ignores `x-forwarded-for` unless **`TRUST_PROXY_HEADERS=true`**; set it only on the app container behind the proxy, never when the app port is reachable directly. `compose.prod.yaml` sets it for the bundled Caddy topology.

Release builds must pass the base Node image **by digest** as the Dockerfile build argument:

```bash
docker build --build-arg NODE_IMAGE=node:24.22.3-alpine3.24@sha256:<digest> -t dorehami-app:<sha> .
```

The Dockerfile's tag-only default exists solely for local/static checks; a floating or tag-only base image is not a release artifact.

## 4. Release procedure (Phase 9 runbook skeleton)
Pin image versions → run CI (tests, `pnpm scan:secrets`, and `pnpm scan:artifacts` over the built `.output`) → backup (§5) → run migrations forward (ADR-0004) → roll app → smoke tests (public page, OTP request with test number where provider permits, registration on a test event) → monitor error/OTP-spend alerts. Rollback = previous app artifact + (schema is forward-only, so rollback relies on expand/contract compatibility, ADR-0004).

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
