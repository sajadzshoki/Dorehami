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
| `verify` | `pnpm lint && pnpm format:check && pnpm typecheck && pnpm test:unit && pnpm config:check && pnpm scan:secrets && pnpm build` | all pass |
| `migrations` | `pnpm test:integration` | 13 tests pass |
| `image` | `pnpm image:check` (static) then the runtime script | static passes; runtime needs a Docker daemon |

The `image` job is what closes AC-P1 7 (build ×2, non-root assertion,
`/api/health`, layer scan). Until it runs, the application image is *implemented*
but not *verified*.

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

      - name: Secret scan (repository)
        run: pnpm scan:secrets

      - name: Production build
        run: pnpm build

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
```
