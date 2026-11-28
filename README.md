# Dorehami — دورهمی

**Discover together.** · «چیزهای تازه، آدم‌های تازه، دورهم.»

Dorehami is a bilingual (Persian/English) event-discovery and community platform. It combines two equal pillars: **event discovery & participation** and **community discovery & engagement**. It is not merely an event-listing website.

> **Current phase: Phase 1 — technical foundation.** The repository contains a Nuxt 4 scaffold, a validated environment boundary, PostgreSQL 18 + Drizzle with a drill-tested migration path, health/readiness endpoints, a non-root Dockerfile and Compose infrastructure definitions — and **no product features** (auth, events, communities, messaging are later phases). Image build and deployment execution are pending a Docker-capable host; see [docs/PROJECT-STATUS.md](docs/PROJECT-STATUS.md) §6.

```bash
corepack enable && pnpm install --frozen-lockfile
cp .env.example .env
pnpm db:migrate && pnpm dev   # needs PostgreSQL; see docs/operations/SETUP.md
```

## Documentation map

| Area              | Entry point                                                                                                                                                                                                                                                                                                                                       |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Product           | [PRD](docs/product/PRD.md) · [Brand](docs/product/BRAND.md) · [MVP scope](docs/product/MVP-SCOPE.md) · [User flows](docs/product/USER-FLOWS.md)                                                                                                                                                                                                   |
| Architecture      | [Architecture](docs/architecture/ARCHITECTURE.md) · [ERD](docs/architecture/ERD.md) · [Domain model](docs/architecture/DOMAIN-MODEL.md) · [API contracts](docs/architecture/API-CONTRACTS.md) · [i18n & dates](docs/architecture/I18N-AND-DATE.md) · [SEO & performance](docs/architecture/SEO-AND-PERFORMANCE.md)                                |
| Security          | [Threat model](docs/security/THREAT-MODEL.md) · [Security baseline](docs/security/SECURITY-BASELINE.md)                                                                                                                                                                                                                                           |
| Decisions         | [ADR index](docs/decisions/README.md)                                                                                                                                                                                                                                                                                                             |
| Roadmap & quality | [Implementation plan](docs/roadmap/IMPLEMENTATION-PLAN.md) · [Acceptance criteria](docs/quality/ACCEPTANCE-CRITERIA.md)                                                                                                                                                                                                                           |
| Operations        | [Setup](docs/operations/SETUP.md) · [Migrations](docs/operations/MIGRATIONS.md) · [CI workflow (pending)](docs/operations/CI-WORKFLOW.md) · [Image workflow](docs/operations/IMAGE-WORKFLOW.md) · [Environment & secrets](docs/operations/ENVIRONMENT-AND-SECRETS.md) · [Deployment & backup plan](docs/operations/DEPLOYMENT-AND-BACKUP-PLAN.md) |
| Status            | [Project status, open questions, risks](docs/PROJECT-STATUS.md) · [Glossary](docs/GLOSSARY.md)                                                                                                                                                                                                                                                    |

## How to read decision labels

Every document distinguishes: **Confirmed** (given in the Phase 0 brief or explicitly decided), **Provisional** (recommended, needs validation), and **Open** (unresolved, tracked in PROJECT-STATUS.md). Assumptions are never presented as facts.
