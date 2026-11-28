# ADR-0003: PostgreSQL + Drizzle ORM

- **Status:** **Accepted** (Phase 1, E-3 verified 2026-11-28) — PG 18 + `pg` driver

## Context / problem
Relational integrity (memberships, registrations, capacity counters), full-text/trigram search for MVP, JSON flexibility for recurrence rules and notification payloads — in TypeScript.

## Options considered
1. **PostgreSQL + Drizzle** — typed schema-as-code, SQL-transparent, versioned migrations (ADR-0004).
2. PostgreSQL + Prisma — mature, but heavier runtime/codegen and less SQL transparency for locking patterns.
3. MySQL/MongoDB — weaker fit (relational invariants; PG search/jsonb) with no compensating benefit.

## Decision
Option 1. Use `timestamptz` UTC everywhere.

**Phase 0.1 evidence (npm registry + docker-library GitHub, 2026-10-14):** `drizzle-orm` 0.45.4 declares peer `pg >=8`; `pg` latest observed 8.23.1; `drizzle-kit` 0.31.11. The official `docker-library/postgres` tree currently maintains major directories 14–19; **recommendation: PostgreSQL 17 or 18 line for MVP (mature, not the newest major), exact minor + image digest pinned at Phase 1 bootstrap from the official image page and recorded here.** Choosing the newest major (19) for a first release is not justified without a Phase 1 restore/upgrade test. Phase 1 must also pick the driver (`pg` vs `postgres-js`) once and record it — peer ranges allow both; do not mix drivers.

## Rationale / consequences
Drizzle keeps the capacity-locking SQL explicit and testable, and its schema doubles as TypeScript types. Trade-offs: smaller plugin ecosystem than Prisma; team must be comfortable writing near-SQL. Constraint rules (partial unique indexes etc.) are defined in the schema, not only in app code. **Validation:** Drizzle version ↔ PG version ↔ Node/Nuxt runtime matrix recorded in Phase 1.

## Phase 1 bootstrap — E-3 result (verified 2026-11-28)

**Decision: PostgreSQL 18 (18.6) as the MVP line, with 17.11 verified as the
fallback; one driver only — `pg` (node-postgres) through `drizzle-orm/node-postgres`.**

| Item | As built | Evidence |
|---|---|---|
| `drizzle-orm` | 0.45.4 | installed and exercised |
| `drizzle-kit` | 0.31.11 | `drizzle-kit check` → "Everything's fine" |
| `pg` (+ `@types/pg`) | 8.23.1 | peer requirement of drizzle-orm is `pg >= 8` |
| PostgreSQL (test harness) | **18.6** | pinned wheel `postgresql-binaries 18.6.0`, sha256 `e2521709…0477` in `tests/support/pg-binary.lock.json` |
| PostgreSQL (17 verification) | **17.11** | `postgresql-binaries 17.11.0`, sha256 `a2225257…2224` |

D-02 is therefore **resolved as a technical decision**: PG 18, `pg` driver. The
17.11 run was not a formality — it proves the schema, the migrator and the drill
are not depending on an 18-only behaviour, which keeps the fallback real.

**What was executed (both lines):**

- `initdb` → `pg_ctl start` → `CREATE DATABASE` on a scratch cluster.
- `node scripts/db-migrate.mjs` from empty: `{"ok":true,"appliedBefore":0,"appliedNow":1}`.
- `pnpm db:status` → `{"recorded":1,"onDisk":1,"pending":[],"inSync":true}`.
- `pg_dump --format=custom` → `pg_restore` into a second database → the
  `__drizzle_migrations` row count (1) and `app_meta` baseline value survive.
- Drizzle query round-trip (`select 1`) and a failing-connection ping that
  returns `ok:false` instead of throwing (readiness contract).

**Not verified here:** the official Docker `postgres` image (Docker Hub is
unreachable from the Phase 1 host; see IMAGE-WORKFLOW §2). The pinned **tag**
is recorded; the **digest** must be captured on a networked host before the
first deployment.

**Status:** Accepted (was "Proposed — validate versions in Phase 1"). D-02 closed.
