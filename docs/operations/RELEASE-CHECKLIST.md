# Release Checklist — Dorehami

Use one copy per release. A box is checked only with pasted evidence (command,
exit code, digest or URL). "It should work" is not evidence.

## A. Scope and authority

- [ ] Release commit and change summary recorded.
- [ ] Explicit authorization for production deployment obtained.
- [ ] No destructive migration or secret rotation without a separate approval.
- [ ] Payment features remain out of scope.

## B. Repository gates

- [ ] `pnpm lint` — pass
- [ ] `pnpm format:check` — pass
- [ ] `pnpm typecheck` — pass
- [ ] `pnpm test:unit` — pass (`__ / __`)
- [ ] `pnpm test:integration` — pass (`__ / __`)
- [ ] `pnpm scan:secrets` and `pnpm scan:artifacts` — clean
- [ ] `pnpm config:check` — pass
- [ ] `pnpm proxy:check` — pass (`27/27`)
- [ ] `COMPOSE_SCHEMA=… node scripts/compose-check.mjs --schema` — pass (`42/42`)
- [ ] `pnpm backup:drill` — pass (`8/8`)
- [ ] `pnpm image:check --static-only` — pass
- [ ] `pnpm audit --prod` reviewed; release blocker status recorded.

## C. Image identity

- [ ] `pnpm build` succeeds.
- [ ] `pnpm image:build` succeeds.
- [ ] `pnpm image:verify` passes; `/api/health` and `/api/ready` both 200.
- [ ] Two builds from the same commit have the same digest.
- [ ] `pnpm release:manifest` written; digest and git SHA match.
- [ ] Image pushed; registry digest equals the manifest digest.
- [ ] `APP_IMAGE_DIGEST` uses that digest, not a tag.

## D. Configuration and secrets

- [ ] `.env.production` exists on the host, mode `0600`, outside Git.
- [ ] Every placeholder replaced; no example value remains.
- [ ] `SESSION_SECRET` ≥32 random chars, generated independently.
- [ ] `DATABASE_URL` host is `postgres` inside Compose; password URL-encoded.
- [ ] MinIO credentials are private; bucket has no anonymous policy.
- [ ] Kavenegar and VAPID values verified without logging them.
- [ ] `TRUST_PROXY_HEADERS=true` only because the proxy overwrites the header.
- [ ] Firewall exposes only 22/80/443; 5432/9000/9001 are closed publicly.

## E. Pre-deploy backup

- [ ] Database dump written, checksum valid, `pg_restore --list` valid.
- [ ] Backup copied off-host and encrypted; restore key available.
- [ ] MinIO mirror/replication status checked (or explicitly not configured).
- [ ] Disk space sufficient for migration + backup.

## F. Deploy

- [ ] `docker compose pull` succeeded for the pinned digest.
- [ ] `docker compose run --rm migrate` exited **0**.
- [ ] `docker compose up -d` started app and proxy.
- [ ] `docker compose ps` shows healthy app, postgres, minio, proxy.
- [ ] `node scripts/minio-check.mjs` reports an existing private bucket.
- [ ] `node scripts/smoke-test.mjs` — `18/18` pass against the public URL.
- [ ] HTTPS certificate valid; HTTP redirects to HTTPS; TLS 1.2/1.3 only.
- [ ] Response headers include CSP + nonce, HSTS, nosniff, frame denial.
- [ ] Login/OTP tested with an authorized test number (if provider permits).
- [ ] No 5xx burst in logs for 15 minutes.

## G. Observability

- [ ] Uptime monitor points at `/api/health` and `/api/ready`.
- [ ] Alert routing tested (one synthetic failure).
- [ ] OTP request/spend alert active.
- [ ] Log retention and disk usage bounded.
- [ ] Backup success / age alert active.

## H. Rollback readiness

- [ ] Previous digest recorded and still pullable.
- [ ] Rollback command tested in the deployment drill or staging.
- [ ] Database backup timestamp is after the last known-good state.
- [ ] Owner/on-call knows the decision threshold and how to invoke rollback.

## I. Post-release

- [ ] Release manifest, digest, migration output and smoke output archived.
- [ ] PROJECT-STATUS updated with verified vs unverified items.
- [ ] Known limitations communicated; no "production-ready" claim beyond evidence.

## Phase 9 evidence (2026-10-14) — checked, blocked or unexecuted

This table is the honest state of the checklist on the Phase 9 host. It does not
replace a per-release copy.

| Area | State on this host |
|---|---|
| A. Scope/authority | Production deployment **not authorized and not attempted**. |
| B. Repository gates | `check`, unit **156**, integration **108**, `proxy:check` **27**, `compose-check --schema` **42**, `backup:drill` **8**, `image:check --static-only` pass; `audit` = **1 high + 5 moderate (blocker)**. |
| C. Image identity | Build/verify **15/15**; two builds produced the same local digest; manifest generated/verified; **no registry push** and the test tree was dirty. |
| D. Configuration/secrets | Example contains placeholders only; scans clean; a filled host env, firewall and live secret rotation were **not executed**. |
| E. Pre-deploy backup | Local dump/checksum/restore verified; **no off-host copy or age key custody**. |
| F. Deploy | **Blocked** — no Docker daemon/registry/domain. Artifact-level equivalents passed. |
| G. Observability | Documented; **no monitor or alert configured/tested**. |
| H. Rollback readiness | Artifact digest rollback **16/16**; **no Compose/registry rollback**. |
| I. Post-release | This document and PROJECT-STATUS updated; no production release occurred. |

A box in sections A–I may be checked only when the corresponding evidence exists
for that release. Do not copy this table into a release as if it were execution
evidence.
