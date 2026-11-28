# Application-Image Workflow — E-1 result (Phase 1)

ADR-0018 asked for an evidence-based decision between a conventional Dockerfile
(Option C, founder-approved default), Dockerfile-less OCI assembly (Option A), and
a verified tarball (Option B, last resort). This file records what was actually
built and tested, including what could **not** be tested on the Phase 1 host.

## 1. Selected workflow: Option C — conventional multi-stage Dockerfile

`Dockerfile` in the repository root:

| Stage | Purpose | Notable properties |
|---|---|---|
| `deps` | Installs the full dependency graph | `pnpm install --frozen-lockfile`; exact Node base; build-script allow-list lives in `pnpm-workspace.yaml` |
| `build` | `pnpm build` (Nitro output) | `NODE_ENV=production` |
| `prod-deps` | Production-only `node_modules` | `--prod`; dev tooling (TypeScript, ESLint, Vitest) never reaches the runtime image |
| `runtime` | `node .output/server/index.mjs` | numeric non-root `USER 10001`, `HEALTHCHECK /api/health`, `curl` only extra package, `.output` + `node_modules` + `db/migrations` + `scripts/db-migrate.mjs` copied |

Why not Option A (Dockerfile-less `crane append`): it needs a registry round-trip
and hand-managed layer composition to express the same four stages, so it is
**more** moving parts for the same result. The founder-approved preference is the
simplest reliable, maintainable workflow, and a reviewed Dockerfile is exactly
that for a small team. Option A remains documented in ADR-0018 as an acceptable
alternative if the Dockerfile fails a criterion; it is not used here.

Why not Option B (tarball + bind mount): it needs a writable host path and a
release-artifact convention that the Dockerfile replaces outright.

## 2. What was verified on this host

| Criterion (ADR-0018) | Status | Evidence |
|---|---|---|
| Base images on exact versions, no `:latest` | Verified (static) | `pnpm image:check` enforces it |
| Non-root runtime user | Verified (static); runtime enforcement in CI | static check + `USER 10001:10001` |
| Frozen-lockfile install | Verified | Dockerfile uses `--frozen-lockfile`; same command passes locally |
| Secret-free layers | Static rule + scanned-at-CI | `Dockerfile` copies no `.env`/secret; CI runs the layer scan |
| Health check present | Verified (static) | `HEALTHCHECK` instruction |
| Image builds and starts | **Not verified on this host** | No Docker daemon is reachable (no `/var/run/docker.sock`, no container tools installed, Docker Hub unreachable from the sandbox) → scripted in `scripts/image-check.ts` (`--runtime-only`); the CI `image` job that would run it is **not committed** (token lacks `workflows` permission) |
| Two builds from one commit byte-identical | **Not verified** | same reason; supported by `--frozen-lockfile` + no timestamps copied in |
| Same image runs migrations | Verified without Docker | `node scripts/db-migrate.mjs` is dependency-only-JS and is what the image's `migrate` service runs; the drill passes |
| Rollback by digest | Designed, not executed | `compose.prod.yaml` pins `@${APP_IMAGE_DIGEST}`; the rollback drill needs a registry |

No claim is made that an image was built in this phase. Docker Hub
(`registry-1.docker.io`, `auth.docker.io`, `ghcr.io`) is unreachable from the
sandbox, so neither a build nor a digest pin can be produced here — inventing a
digest would be worse than leaving it to CI.

## 3. Digest pinning — required before first deployment

`Dockerfile` pins exact **tags** (`node:24.22.3-alpine3.24`, `postgres:18.6-alpine`,
`minio/minio:RELEASE.2025-10-15T17-29-55Z`, `caddy:2.11.7`). Tags are mutable, so
before the first real deployment each must be replaced by its digest:

```bash
docker buildx imagetools inspect node:24.22.3-alpine3.24
docker buildx imagetools inspect postgres:18.6-alpine
docker buildx imagetools inspect minio/minio:RELEASE.2025-10-15T17-29-55Z
docker buildx imagetools inspect caddy:2.11.7
```

Record each digest in `DEPLOYMENT-AND-BACKUP-PLAN.md` and use `image: name@sha256:…`.
This is tracked as an open Phase 1 item (not silently assumed done).

## 4. Reproducing the build

```bash
docker build -t dorehami-app:local .
docker run --rm -p 3000:3000 --env-file .env.production.local dorehami-app:local
curl -fsS http://127.0.0.1:3000/api/health
```

`--env-file` supplies `DATABASE_URL`, `APP_BASE_URL`, `NODE_ENV=production`; the
container fails fast and names any missing variable.
