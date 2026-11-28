# Dorehami — دورهمی

**Discover together.** · «چیزهای تازه، آدم‌های تازه، دورهم.»

Dorehami is a bilingual (Persian/English) event-discovery and community platform. It combines two equal pillars: **event discovery & participation** and **community discovery & engagement**. It is not merely an event-listing website.

> **Current phase: Phase 7 — organizer workspace and administration.** The repository contains the technical foundation, phone-OTP identity, the event slice (organizer activation, discovery/calendar, transactional registration, ICS), the community slice (lifecycle/review, memberships and manager roles, posts/comments/reactions with moderation, blocking, shared-context DMs, reports, media uploads), a notification/PWA shell with a transactional Web Push outbox, and the organizer/admin workspaces. Organizers edit profiles, request verification, manage events and see a privacy-filtered registration overview; admins review users, organizers, events and communities, work the report queue, manage taxonomy/settings and read the redacted audit feed. Account suspension and organizer-capability suspension are separate audited flows; no payments, tickets, refunds or settlements exist. The UI is API-driven and Persian-first. Deployment execution, a live MinIO verification, scheduled occurrence top-up and a real browser install/push pass are still pending. See [docs/PROJECT-STATUS.md](docs/PROJECT-STATUS.md).

```bash
corepack enable && pnpm install --frozen-lockfile
cp .env.example .env
pnpm db:migrate && pnpm seed:dev && pnpm dev   # needs PostgreSQL; seed is local-only
```

## Documentation map

| Area              | Entry point                                                                                                                                                                                                                                                                                                                                                                                           |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Product           | [PRD](docs/product/PRD.md) · [Brand](docs/product/BRAND.md) · [MVP scope](docs/product/MVP-SCOPE.md) · [User flows](docs/product/USER-FLOWS.md)                                                                                                                                                                                                                                                       |
| Architecture      | [Architecture](docs/architecture/ARCHITECTURE.md) · [ERD](docs/architecture/ERD.md) · [Domain model](docs/architecture/DOMAIN-MODEL.md) · [API contracts](docs/architecture/API-CONTRACTS.md) · [i18n & dates](docs/architecture/I18N-AND-DATE.md) · [SEO & performance](docs/architecture/SEO-AND-PERFORMANCE.md)                                                                                    |
| Security          | [Threat model](docs/security/THREAT-MODEL.md) · [Security baseline](docs/security/SECURITY-BASELINE.md)                                                                                                                                                                                                                                                                                               |
| Decisions         | [ADR index](docs/decisions/README.md)                                                                                                                                                                                                                                                                                                                                                                 |
| Roadmap & quality | [Implementation plan](docs/roadmap/IMPLEMENTATION-PLAN.md) · [Acceptance criteria](docs/quality/ACCEPTANCE-CRITERIA.md)                                                                                                                                                                                                                                                                               |
| Operations        | [Setup](docs/operations/SETUP.md) · [Admin runbook](docs/operations/ADMIN-RUNBOOK.md) · [Migrations](docs/operations/MIGRATIONS.md) · [CI workflow (pending)](docs/operations/CI-WORKFLOW.md) · [Image workflow](docs/operations/IMAGE-WORKFLOW.md) · [Environment & secrets](docs/operations/ENVIRONMENT-AND-SECRETS.md) · [Deployment & backup plan](docs/operations/DEPLOYMENT-AND-BACKUP-PLAN.md) |
| Status            | [Project status, open questions, risks](docs/PROJECT-STATUS.md) · [Glossary](docs/GLOSSARY.md)                                                                                                                                                                                                                                                                                                        |

## How to read decision labels

Every document distinguishes: **Confirmed** (given in the Phase 0 brief or explicitly decided), **Provisional** (recommended, needs validation), and **Open** (unresolved, tracked in PROJECT-STATUS.md). Assumptions are never presented as facts.
