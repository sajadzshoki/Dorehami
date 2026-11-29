# CI Workflow — pending maintainer commit

**Status: not active.** This workflow was written and reviewed during Phase 1 but
could not be committed: the session's GitHub integration token may not create
files under `.github/workflows/` (`refusing to allow a GitHub App to create or
update workflow ... without workflows permission`). Nothing here has run.

To activate it, a maintainer with the required token/app permission should:

```bash
mkdir -p .github/workflows
# copy the YAML block below into .github/workflows/ci.yml
git add .github/workflows/ci.yml
git commit -m "ci: add verification, migration and image jobs"
git push
```

Every command it runs is already verified locally:

| Job | Local equivalent | Local result |
|---|---|---|
| `verify` | `pnpm lint && pnpm format:check && pnpm typecheck && pnpm test:unit && pnpm config:check && pnpm scan:secrets && pnpm proxy:check && pnpm build && pnpm scan:artifacts` | all pass |
| `migrations` | `pnpm test:integration && pnpm backup:drill` | 108 integration tests + 8 backup-drill checks pass |
| `image` | `docker build` ×2, `docker image inspect`, then `scripts/image-check.ts --runtime-only` | **this job is the one that closes the remaining AC-P1 7/10/11 gap**; it has never run |
| `compose` (added in Phase 2) | `pnpm compose:check --schema` and `docker compose config` | offline checks pass (27); `docker compose config` needs a Docker CLI |

Local evidence that does not need a daemon (run these before pushing):

```bash
pnpm image:build && pnpm image:verify      # 15 checks incl. reproducibility input
IMAGE_OUT_DIR=artifacts/image-b pnpm image:build && pnpm image:verify --compare artifacts/image-b
pnpm compose:check                         # + COMPOSE_SCHEMA=… pnpm compose:check --schema
DOREHAMI_PG_BIN_DIR=… pnpm deploy:drill    # v1 → v2 → rollback, 16 checks
pnpm tokens:check && pnpm ui:check         # Phase 2 design-system + shell checks
```

The `image` job is what closes AC-P1 7 (build ×2, non-root assertion,
`/api/health`, layer scan). Until it runs on a Docker host, the application image
is verified as an **artifact** but not as a running container — see
`IMAGE-WORKFLOW.md` §2.

## The workflow

```yaml
name: CI

on:
  push:
    branches: ['**']
  pull_request:

permissions:
  contents: read

concurrency:
  group: ci-${{ github.ref }}
  cancel-in-progress: true

env:
  # No telemetry, no interactive prompts, deterministic pnpm behaviour in CI.
  NUXT_TELEMETRY_DISABLED: '1'
  COREPACK_ENABLE_DOWNLOAD_PROMPT: '0'
  CI: 'true'

jobs:
  verify:
    name: Lint, typecheck, tests, build
    runs-on: ubuntu-24.04
    timeout-minutes: 30
    steps:
      - uses: actions/checkout@v4

      - name: Enable the pinned package manager (Corepack)
        run: corepack enable

      - uses: actions/setup-node@v4
        with:
          # Pinned exact version (see .nvmrc / .node-version / ADR-0001).
          node-version-file: .nvmrc
          cache: pnpm

      - name: Install dependencies from the committed lockfile
        run: pnpm install --frozen-lockfile

      - name: Lint
        run: pnpm lint

      - name: Formatting
        run: pnpm format:check

      - name: Typecheck (app + tooling)
        run: pnpm typecheck

      - name: Unit tests
        run: pnpm test:unit

      - name: Configuration checks
        run: pnpm config:check

      - name: Reverse-proxy contract
        run: pnpm proxy:check

      - name: Secret scan (repository)
        run: pnpm scan:secrets

      - name: Production build
        run: pnpm build

      - name: Secret scan (built artifacts)
        run: pnpm scan:artifacts

  migrations:
    name: Migration drill (PostgreSQL 18)
    runs-on: ubuntu-24.04
    timeout-minutes: 20
    needs: verify
    steps:
      - uses: actions/checkout@v4

      - name: Enable the pinned package manager (Corepack)
        run: corepack enable

      - uses: actions/setup-node@v4
        with:
          node-version-file: .nvmrc

      - name: Install dependencies from the committed lockfile
        run: pnpm install --frozen-lockfile

      - name: PostgreSQL connectivity and migration failure drill
        run: pnpm test:integration

      - name: Backup/restore drill (real pg_dump + pg_restore)
        run: pnpm backup:drill

  image:
    name: Application image (ADR-0018)
    runs-on: ubuntu-24.04
    timeout-minutes: 40
    needs: verify
    steps:
      - uses: actions/checkout@v4

      - name: Enable the pinned package manager (Corepack)
        run: corepack enable

      - uses: actions/setup-node@v4
        with:
          node-version-file: .nvmrc

      - name: Install dependencies (for the check script runtime)
        run: pnpm install --frozen-lockfile

      - name: Static image checks (Dockerfile policy)
        run: pnpm image:check

      - name: Build image twice (reproducibility evidence)
        run: |
          docker build --build-arg NODE_IMAGE=node:24.22.3-alpine3.24 -t dorehami-app:run1 .
          docker build --build-arg NODE_IMAGE=node:24.22.3-alpine3.24 -t dorehami-app:run2 .
          docker image inspect dorehami-app:run1 --format 'run1 {{.Id}}'
          docker image inspect dorehami-app:run2 --format 'run2 {{.Id}}'

      - name: Runtime image checks (non-root, health, layer scan)
        run: DOREHAMI_IMAGE_TAG=dorehami-app:run2 node --import tsx scripts/image-check.ts --runtime-only

      - name: Compose definitions are valid
        env:
          APP_IMAGE_DIGEST: sha256:0000000000000000000000000000000000000000000000000000000000000000
          DOMAIN: example.com
          APP_BASE_URL: https://example.com
          DATABASE_URL: postgres://dorehami@postgres:5432/dorehami
          POSTGRES_PASSWORD: ci-password
          MINIO_ROOT_USER: ci-user
          MINIO_ROOT_PASSWORD: ci-password
          SESSION_SECRET: ci-session-secret-0123456789abcdef
          SMS_PROVIDER: kavenegar
          KAVENEGAR_API_KEY: ci-key
          KAVENEGAR_SENDER: '1000'
          MINIO_ACCESS_KEY: ci-key
          MINIO_SECRET_KEY: ci-secret
        run: |
          pnpm compose:check
          docker compose -f compose.yaml -f compose.prod.yaml config --quiet
```
