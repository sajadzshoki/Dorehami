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
| Image artifact builds, is byte-reproducible, and its own CMD serves the app | **Verified without a daemon** (`pnpm image:build` + `pnpm image:verify`) | Two independent builds of the same commit produced the identical manifest digest `sha256:749f1494…c69c82`; 15/15 `image:verify` checks pass (digests, non-root `10001:10001`, no dev tooling, no dev TypeScript, `.output` present, migration assets, clean secret scan, migrations applied from the layer, `/api/health` 200, `/api/ready` 200) |
| Kernel-namespace container start (`docker run`) | **Blocked — no container runtime on this host** | No Docker/Podman binary, no `/var/run/docker.sock`, `unshare -Ur` yields `CapEff=0`, and `registry-1.docker.io` is unreachable (exit 000). Runner: `pnpm image:verify` prints this limitation in its own output |
| Same image runs migrations | Verified | `scripts/db-migrate.mjs` executed from the extracted layer applied `0000_foundation`; the drill reuses the same runner |
| Rollback by digest | Verified without a registry (`pnpm deploy:drill`) | v1 → v2 → rollback to v1's digest; readiness gates pass at each step, migration bookkeeping unchanged (`drizzle.__drizzle_migrations` = 1 row), baseline data survived |
| `docker load` compatibility | Verified (structural) | `artifacts/image/manifest.json` is Docker-schema v2 with a config blob and one layer; `index.json` + OCI layout + `oci-layout` are present |
| `docker compose config` validation | Verified offline (`pnpm compose:check --schema`) | Both files parse, merge as intended, and validate against the official Compose Specification schema (draft 2020-12, fetched from `compose-spec/compose-spec`) |

**What is deliberately not claimed.** No `docker build` and no `docker run`
executed on this host, because no daemon and no registry are reachable. Instead,
`scripts/image-build.mjs` executes the Dockerfile's four stages directly (it
parses `ARG`/`ENV`/`WORKDIR`/`USER`/`CMD`/`HEALTHCHECK`/`EXPOSE` from the
Dockerfile and fails if the runtime stage gains a step it cannot mirror), and
`scripts/image-verify.mjs` validates the resulting OCI artifact, extracts its
layer, starts a real PostgreSQL 18.6, runs the image's own migration runner, and
executes the image's own CMD. The digest above is the digest of that artifact —
it is reproducible and verifiable, but it is **not** a registry digest and must
not be pasted into a deployment until the same commit has been built by Docker
(CI) and the resulting digest recorded here.

Run locally:

```bash
pnpm image:build                      # → artifacts/image (OCI layout + docker-load manifest)
DOREHAMI_PG_BIN_DIR=… pnpm image:verify
IMAGE_OUT_DIR=artifacts/image-b pnpm image:build && pnpm image:verify --compare artifacts/image-b
pnpm compose:check                    # structural Compose checks
COMPOSE_SCHEMA=/path/compose-spec.json pnpm compose:check --schema
DOREHAMI_PG_BIN_DIR=… pnpm deploy:drill  # v1 → v2 → rollback, against a throwaway database
```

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
For the app base layer, pass the digest through the build argument:

```bash
docker build --build-arg NODE_IMAGE=node:24.22.3-alpine3.24@sha256:<digest> -t dorehami-app:<sha> .
```

This is tracked as an open Phase 1 item (not silently assumed done).

## 4. Reproducing the build

```bash
docker build -t dorehami-app:local .
docker run --rm -p 3000:3000 --env-file .env.production.local dorehami-app:local
curl -fsS http://127.0.0.1:3000/api/health
```

`--env-file` supplies `DATABASE_URL`, `APP_BASE_URL`, `NODE_ENV=production`; the
container fails fast and names any missing variable.
