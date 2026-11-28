# ADR-0001: Nuxt 4 + Nitro as the application platform

- **Status:** **Accepted** (Phase 1, E-2 verified 2026-11-28) — supersedes the Phase 0 "Proposed" status

## Context / problem
One small team must ship SSR SEO pages, an interactive app, and a JSON API in fa/en, on a single VPS, in TypeScript.

## Options considered
1. **Nuxt 4 (Vue 3, Nitro server routes)** — one codebase for SSR pages + API; strong i18n/SEO story.
2. Separate Vue SPA + Node API — simpler mental split, but duplicates routing/auth, weakens SSR/SEO, more ops.
3. Next.js/React — capable, but team/product direction and brief specify Vue/Nuxt; switching adds no product value.

## Decision
Adopt option 1: Nuxt 4 + Vue 3 + TypeScript (strict) + Nitro routes; Tailwind CSS and Nuxt UI **subject to Phase 1 compatibility verification** with the exact Nuxt 4 version pinned then.

## Rationale / consequences
Single deployable, SSR where it matters, file-based structure maps to the module boundaries in ARCHITECTURE §3. Trade-offs: Nitro/Vue ecosystem churn — mitigated by pinning versions, avoiding edge APIs, and keeping domain logic framework-light so modules are testable without Nuxt.

## Phase 0.1 compatibility evidence (npm registry, checked 2026-10-14 — re-verify at Phase 1 bootstrap; these are ceilings, not a lockfile)

| Package | Latest observed | Constraint evidence |
|---|---|---|
| `nuxt` | 4.6.1 | engines: Node `^22.22.3 \|\| ^24.15.0 \|\| >=26.0.0`; bundles Vue `^3.5.43` |
| `@nuxt/ui` | 4.11.3 | depends on Nuxt kit `^4.5.2`, Tailwind CSS `^4.3.3` (`@tailwindcss/vite`), TypeScript peer `^5.6.3 \|\| ^6 \|\| ^7` |
| `tailwindcss` | 4.3.3 | Tailwind v4 line required by Nuxt UI 4 — Tailwind v3 configs/plugins are not interchangeable |
| `@nuxtjs/i18n` | 10.6.0 | Nuxt kit `^4.5.1`, Node `>=20.11.1` |
| `@vite-pwa/nuxt` | 1.1.1 | present; maturity still validated in Phase 6 per ADR-0014 |
| `typescript` | 7.0.2 latest; **5.9.3 latest 5.x** | Recommendation: pin the latest 5.x at bootstrap (conservative tooling compatibility), not the newest major, until Phase 1 typecheck proves otherwise |

**Runtime decision from evidence:** Node 24 LTS line at or above the floor Nuxt declares (`^24.15.0`); Phase 1 pins the exact official Node image by digest (ADR-0018) and records it here. Node 26 is allowed by engines but is not the LTS choice for a first production release.
**Package manager:** pnpm via Corepack, exact version pinned in `packageManager` at bootstrap and in CI; npm is the fallback only if a Phase 1 blocker is documented. No version is claimed here beyond what the registry showed on the check date.

## Phase 1 bootstrap — E-2 result (verified 2026-11-28 on the Phase 1 host)

The registry was re-checked on bootstrap day (evidence drifts; these are the
versions actually installed and exercised):

| Package | Pinned version | Note |
|---|---|---|
| `nuxt` | **4.7.0** | engines Node `^22.22.3 \|\| ^24.15.0 \|\| >=26`; bundles Vue `^3.5.46` |
| `vue` / `vue-router` | 3.5.46 / 5.5.3 | resolved by Nuxt; pinned explicitly to keep the lockfile honest |
| `@nuxt/ui` | **4.13.1** | requires Nuxt kit `^4.6.4`, Tailwind `^4.3.5`; TypeScript peer `^5.6.3 \|\| ^6 \|\| ^7` |
| `tailwindcss` | 4.3.x (transitive via Nuxt UI) | v4 config style; no separate `tailwind.config.js` |
| `typescript` | **5.9.3** | deliberate: latest 5.x line, not the 7.x major |
| `vue-tsc` | 3.3.14 | peer `typescript >=5.0.0` |
| `eslint` / `@nuxt/eslint` | **10.15.0** / 1.17.0 | 10.16.0 was **rejected** by pnpm 12's `minimumReleaseAge` policy (published hours earlier); 10.15.0 is the newest acceptable release |
| `pnpm` | **12.23.0** | `packageManager` + Corepack; `node >=18` |
| `vitest` | 5.1.2 | engines Node `^22.12 \|\| ^24 \|\| >=26` |
| `@types/node` | 24.9.2 | matches the production Node major line |

**Node runtime decision:** production and CI pin **Node 24.22.3** (`.nvmrc`,
`.node-version`, `package.json#engines`, `node:24.22.3-alpine3.24` in the
Dockerfile). The Phase 1 host itself runs Node 22.22.3, which the engines range
also allows; every command below was executed on 22.22.3, so the 22.x floor is
empirically supported and 24.x is the deployment target. This discrepancy is
recorded rather than hidden: CI (`node-version-file: .nvmrc`) exercises 24.22.3.

**Verification evidence (all on the Phase 1 host):**

- `pnpm install --frozen-lockfile` from a clean `node_modules` — pass.
- `pnpm typecheck` (Nuxt app + `tsc` over scripts/tests) — pass, zero errors.
- `pnpm lint`, `pnpm format:check` — pass.
- `pnpm build` — pass, `.output/server/index.mjs` produced (≈6.3 MB output).
- `pnpm test:all` — 30 tests pass (17 unit, 13 integration).
- pnpm 12 supply-chain policies active: `minimumReleaseAge`, frozen-lockfile
  verification, and an explicit `allowBuilds` list in `pnpm-workspace.yaml`
  (only `esbuild` and `vue-demi` may run install scripts).

**Status:** Accepted (was "Proposed — validate in Phase 1"); E-2 complete.
