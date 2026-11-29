# Developer Setup — Dorehami

**Status: Phase 1 (technical foundation).** These steps have been executed on the
Phase 1 verification host (Debian 12, Node 22.22.3, PostgreSQL 18.6/17.11 local
binaries) — see `docs/PROJECT-STATUS.md` §6 for the recorded evidence and for the
steps that could not be executed here (Docker image build).

No product features exist yet: the app has one placeholder route plus health and
readiness endpoints. Do not add product code without a phase change in
`docs/roadmap/IMPLEMENTATION-PLAN.md`.

## 1. Prerequisites

| Tool | Pinned version | Where it is pinned |
|---|---|---|
| Node.js | 24.22.3 (LTS line; minimum 22.22.3) | `.nvmrc`, `.node-version`, `package.json#engines` |
| pnpm | 12.23.0 via Corepack | `package.json#packageManager` |
| PostgreSQL | 18.6 by default (17.11 tested as the fallback line) | `compose.yaml` / `tests/support/pg-binary.lock.json` |
| Docker + Compose (optional locally) | any recent version | `compose.yaml` |

Node is installed by the developer (nvm/fnm/asdf or the official installer);
Corepack ships with Node and provisions the exact pnpm version.

## 2. First run from a clean checkout

```bash
corepack enable                 # activates pnpm@12.23.0 from packageManager
pnpm install --frozen-lockfile  # fails instead of silently resolving newer versions
cp .env.example .env            # dummy values only; replace the password locally
```

Start the infrastructure (PostgreSQL + MinIO):

```bash
cp .env.compose.example .env.compose   # dummy values; compose reads this file
docker compose --env-file .env.compose up -d
docker compose ps                      # both services must report "healthy"
```

Apply the schema, then start the dev server:

```bash
pnpm db:migrate     # creates the schema, app_meta and drizzle bookkeeping
pnpm db:status      # {"inSync":true}
pnpm dev            # http://localhost:3000
```

If Docker is unavailable, point `DATABASE_URL` at any PostgreSQL 17/18 instance
and run the same two commands.

### Without Docker (test harness only)

The integration tests can start a disposable PostgreSQL cluster themselves:

```bash
pnpm test:integration        # downloads the pinned binaries once (linux-x64)
TEST_DATABASE_URL=postgres://user:pass@host:5432/postgres pnpm test:integration
```

`TEST_DATABASE_URL` is used as an admin connection; each test creates its own
database. The tests never touch a developer's persistent database.

## 3. Everyday commands

| Command | Purpose |
|---|---|
| `pnpm dev` | Dev server with HMR |
| `pnpm build` | Production build into `.output/` |
| `pnpm preview` | Serve the production build locally |
| `pnpm typecheck` | `nuxt typecheck` (app) + `tsc` (scripts/tests) |
| `pnpm lint` / `pnpm lint:fix` | ESLint (flat config, Nuxt presets) |
| `pnpm format:check` | Prettier check (CI-enforced) |
| `pnpm test:unit` | Fast unit tests (no database) |
| `pnpm test:integration` | PostgreSQL connectivity + migration drill |
| `pnpm test:all` | Both suites |
| `pnpm config:check` | Env-validation contract checks |
| `pnpm scan:secrets` | Repository secret scan |
| `pnpm db:generate` | Generate a migration from `db/schema.ts` (drizzle-kit) |
| `pnpm db:migrate` | Apply pending migrations (production path) |
| `pnpm db:migrate -- --dry-run` | Show pending count, change nothing |
| `pnpm db:status` | Compare recorded vs on-disk migrations |
| `pnpm image:check` | Static Dockerfile checks (ADR-0018) |
| `pnpm ci` | Everything CI runs except the integration suite |

## 4. Endpoints

| Route | Meaning |
|---|---|
| `GET /` | Placeholder route proving SSR/build (not a product screen) |
| `GET /api/health` | Liveness — process only, never touches the database |
| `GET /api/ready` | Readiness — 200 only with database reachable **and** migrations recorded; 503 otherwise |

## 5. Troubleshooting

| Symptom | Cause / fix |
|---|---|
| `ERR_PNPM_OUTDATED_LOCKFILE` | `package.json` changed without regenerating: run `pnpm install`, commit `pnpm-lock.yaml` |
| `ERR_PNPM_MINIMUM_RELEASE_AGE_VIOLATION` | pnpm 12 refuses packages published minutes ago. Choose an older patch release (as was required for `eslint@10.15.0`) rather than relaxing the policy |
| `ERR_PNPM_IGNORED_BUILDS` | A dependency's install script needs approval: add it to `allowBuilds` in `pnpm-workspace.yaml` only after reviewing why it needs one |
| `[fatal] Invalid environment configuration: …` | Production boot failed validation on purpose; the message names the variable, never its value |
| `/api/ready` returns 503 with `database.ok:false` | PostgreSQL unreachable: check `DATABASE_URL`, container health, firewall |
| `/api/ready` returns 503 with `migrations.ok:false` | Migrations not applied: `pnpm db:migrate` |
| Integration tests skip/fail on arm64 or macOS | Pinned test binaries are linux-x64 only: set `TEST_DATABASE_URL` |

## 6. What is intentionally absent

Authentication, profiles, events, communities, messaging, notifications, product
UI, i18n routing, design tokens, PWA/SEO features, and any product-domain table.
These belong to Phases 2+ and are listed as exclusions in the roadmap.

## 7. Continuous integration (pending — must be added by a maintainer)

A CI workflow (`.github/workflows/ci.yml`: `verify`, `migrations`, `image` jobs)
was written and validated locally — its full text is preserved in
[CI-WORKFLOW.md](CI-WORKFLOW.md) — but **could not be committed**: the
integration token used for this session is not permitted to create files under
`.github/workflows/` (GitHub returns `refusing to allow a GitHub App to create or
update workflow ... without workflows permission`). The file is therefore **not
in the repository**, and no CI has run.

To close AC-P1 7, the maintainer must add that workflow (or grant the app
`workflows` permission) and let the `image` job build and start the container.
Everything the workflow runs is already scripted and reproducible locally
(`pnpm check`, `pnpm test:integration`, `pnpm image:check`), so the workflow file
is a thin wrapper over commands that pass.

**Until then, AC-P1 7, 10 and 11 remain blocked by external resources** — no
image has been built in this project's history.

## Production host setup

This document covers local development. For a production host, follow
[`PRODUCTION-RUNBOOK.md`](PRODUCTION-RUNBOOK.md): DNS, firewall (only 80/443),
Docker Engine + Compose, `/srv/dorehami`, `.env.production` (0600, from the secret
store), `APP_IMAGE_DIGEST`, the one-shot `migrate`, then `up -d`. The complete
release gate is [`RELEASE-CHECKLIST.md`](RELEASE-CHECKLIST.md), and recovery is
[`DISASTER-RECOVERY.md`](DISASTER-RECOVERY.md).

Do not copy the development `.env` to a server. The production configuration gate
rejects mock SMS and in-memory media explicitly.

## Local testing without an SMS provider (Phase 10)

The quickest path is:

```bash
cp .env.example .env          # sets SMS_PROVIDER=mock and a local SESSION_SECRET
# start PostgreSQL (docker compose up -d postgres, or use an existing local DB)
pnpm dev:mock
```

`pnpm dev:mock` applies migrations, seeds the realistic local sample catalogue
(idempotent, development only) and starts Nuxt with:

```
DEV_AUTH_MOCK=true
DEV_OTP_CODE=123456
DEV_MOCK_DATA=true
DEV_DEMO_PHONE=09120000001
```

Open `http://localhost:3000/fa/login`. The development panel shows the code; the
seeded demo number is offered as a shortcut. Requesting a code does not call an
SMS provider—the mock adapter receives it—and the fixed code still expires,
counts attempts and is single-use. You can use any valid Iranian mobile number.

To disable the seams, set `DEV_AUTH_MOCK=false` and `DEV_MOCK_DATA=false` (or
remove them) and restart. `NODE_ENV=production` rejects all three development
flags at boot; see `ENVIRONMENT-AND-SECRETS.md`.

The sample data is inserted into the local PostgreSQL database by
`scripts/seed-dev.mjs`. It is not a fixture API and it is never loaded in
production.
