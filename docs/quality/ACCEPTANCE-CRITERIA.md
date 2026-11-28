# MVP Acceptance Criteria — Dorehami

Measurable criteria verified in Phase 8 (many land with their feature phase). A criterion passes only with an automated test or a documented manual check executed and recorded.

## Auth & accounts (AC-AUTH)
1. OTP login completes end-to-end with the real provider in a production-like environment; mock provider is rejected at boot in production mode (T-22).
2. Expired, reused, and brute-forced OTPs are rejected with stable error codes; lockout after 5 attempts; resend cooldown enforced (tests).
3. Logout revokes the session server-side (replayed token → 401); login rotates the session token.
4. Optional password set/change works with hashing per baseline; password login is rate-limited.
5. Onboarding (interests + city + privacy defaults) is completable in fa (RTL, Jalali irrelevant here) and en, keyboard-only.

## Discovery & events (AC-EVENT)
6. Public discovery without login: search + filters (category, city, time, format) return only published content; Persian/Arabic query variants match (test corpus).
7. Event pages show localized date/time, format/location, capacity state, organizer, community link; cancelled occurrences are clearly marked and unregistrable.
8. Registration: 50 parallel attempts at capacity 10 → exactly 10 confirmed; duplicate attempts return `ALREADY_REGISTERED` without a second row; retries are safe.
9. Attendee cancellation frees a seat immediately (subsequent registration succeeds); organizer capacity reduction below confirmed count is rejected.
10. Recurring series: occurrences materialize per rule in the event timezone; cancelling one occurrence leaves others registrable; series cancellation cancels/notifies future occurrences only.
11. ICS file imports into at least two mainstream calendar apps with correct times.
12. No attendee phone numbers/personal data exposed to organizers or public pages (field-level API tests).

## Communities & messaging (AC-COMM / AC-DM)
13. Join/leave/post/comment/react/report flows enforce membership server-side (BOLA suite green).
14. DMs readable only by the two participants (cross-user access tests); initiation outside allowed contexts is rejected.
15. Publication review: low-trust organizer content is not public before approval; rejection returns it to draft with a reason; notifications sent.

## Notifications & PWA (AC-NOTIF)
16. Every defined trigger creates an in-app notification; push is sent only with subscription + preference enabled; disabling a type stops its pushes.
17. App is installable (manifest + SW audit), works offline to the defined shell extent, and never shows cached private data after logout.

## Admin (AC-ADMIN)
18. Admin can manage users/events/communities/categories/cities/reports and view audit logs; every sensitive action writes exactly one append-only audit entry; non-admins get 403 on all admin routes.

## Platform (AC-PLAT)
19. Both locales fully usable RTL/LTR with no untranslated UI chrome on critical journeys; language switch preserves the equivalent page.
20. Performance: LCP ≤ 2.5s / INP ≤ 200ms / CLS ≤ 0.1 on home, event, community pages under the documented lab conditions, or explicit waiver recorded.
21. Accessibility audit (WCAG 2.2 AA) on critical journeys passes or waivers recorded; keyboard-only completion of J1–J4 demonstrated.
22. SEO: sample public pages have correct canonical/hreflang/OG/structured data; private routes are `noindex` and absent from the sitemap; sitemap contains only published content.
23. Backups: restore drill from a real backup reproduces data + media; missing-secret production boot fails with a clear message; secret scan of repo is clean.
24. No fabricated data in production paths: with SMS unconfigured, OTP request returns an honest error (never success).

## Phase 0.1 additions — packaging, authorization & event edge cases (AC-AUDIT)
25. **Application-image workflow (Phase 1, amended Phase 0.2):** the ADR-0018 selected workflow — a conventional Dockerfile by founder-approved default (D-01/Option C), or the Dockerfile-less assembly only if experiment E-1 proves it against the identical criteria — builds the app, runs it via Compose, executes one migration with the same image, and rolls back by digest. *(Superseded Phase 0.1 wording required “no Dockerfile”; founder decision D-01 lifted that constraint, so the presence of a reviewed Dockerfile is no longer a failure — an **unrecorded** workflow choice is.)* Evidence is recorded in ADR-0018; see AC-P1 7–8.
26. **Migration failure drill (Phase 1):** apply-from-empty, apply-over-previous, an induced mid-deploy migration failure (old app still serves, deploy halts), and restore-from-backup all demonstrated on a throwaway stack.
27. **Permission matrix conformance:** every DOMAIN-MODEL §11 cell is covered by an automated test, including: community managers get no rights over a linked event they don't organize; admins cannot register on behalf of users or bulk-export attendees; organizers never receive phone numbers.
28. **Attendee privacy:** anonymous responses contain counts only; `public` visibility still requires authentication; suspended users' existing sessions stop working immediately (test).
29. **Material-change notifications:** rescheduling a registered occurrence (start/location/format) notifies every confirmed registrant with old→new values and preserves registrations; a series-rule edit never moves an occurrence that has registrations.
30. **DST correctness:** recurrence expansion passes gap (nonexistent local time) and fold (ambiguous local time) tests in a DST-observing timezone, and Jalali/Gregorian rendering of the same instant agrees on ordering in both locales.
31. **Suspension/deletion semantics:** organizer suspension blocks management without auto-cancelling events; community archival converts linked events to standalone under their organizer; account deletion releases the phone for re-registration only after anonymization completes.
32. **Blocking (if D-05 approved):** a blocked user cannot initiate or send; the failure reveals nothing about the block; unblocking restores messaging; report remains available throughout.
33. **Lost-update protection:** two concurrent organizer edits to one occurrence yield one success and one `REVISION_CONFLICT` — never a silent overwrite.

## Phase 1 foundation acceptance (AC-P1) — measurable; none may be marked passed before it is tested

Status after Phase 1 (2026-11-28). Each item carries exactly one classification:
**Verified & passing** · **Implemented, not verified** · **Blocked by external resources** · **Deferred with explicit reason**. Evidence: `docs/PROJECT-STATUS.md` §6 and the referenced files.

1. **Fresh-checkout setup** — **Verified & passing** (with a documented environment caveat). `corepack enable` → `pnpm install --frozen-lockfile` → `pnpm db:migrate` → `pnpm dev`/`pnpm build` ran from a clean dependency tree using only `docs/operations/SETUP.md`. Docker-based infrastructure steps in that guide were **not** executed here (no Docker); the guide marks them as the Docker path and offers the documented non-Docker alternative, which was executed.
2. **Secrets hygiene** — **Verified & passing** for the repository: `pnpm scan:secrets` covers tracked and untracked non-ignored files with credential-shape rules; `.env.example` holds dummy values only; production boot without `DATABASE_URL` or with `SMS_PROVIDER=mock` exits 1 naming the variable and never its value. **Image-layer scanning** is scripted (`scripts/image-check.ts`) but **not yet executed** — it needs a Docker daemon, and the CI file could not be committed (see AC-P1 7).
3. **Pinned dependencies** — **Verified & passing**. Exact versions for all direct dependencies, `pnpm-lock.yaml` committed, `--frozen-lockfile` install succeeds from scratch, `packageManager` pins pnpm 12.23.0. Versions match ADR-0001/0003 as re-verified on bootstrap day.
4. **Type & lint** — **Verified & passing**. `pnpm typecheck` (Nuxt strict + `tsc` over scripts/tests) and `pnpm lint` (ESLint 10 flat config) both exit 0 with zero errors; `pnpm format:check` passes.
5. **Production build** — **Verified & passing**. `pnpm build` completes from a clean tree and produces `.output/server/index.mjs`, which was then started and served.
6. **Readiness honesty** — **Verified & passing**. With PostgreSQL stopped: `503 {"status":"not_ready"}`; after restart: `200 {"status":"ready"}`, and `/api/health` stayed `200` throughout (liveness must not depend on the DB). Bodies contain flags and latencies only; asserted by unit tests.
7. **Image reproducibility & start** — **Verified & passing for the artifact; blocked for the kernel-namespace start.** *(Re-assessed after Phase 1 follow-up.)* Two independent executions of the Dockerfile's stages produced **byte-identical OCI manifests**: `sha256:749f1494cfbae9fadeb7f8887f809448944bed387a6d4518d14a836cacb69c82` (evidence: `pnpm image:build` twice + `pnpm image:verify --compare`; builder `scripts/image-build.mjs`, verifier `scripts/image-verify.mjs`). `pnpm image:verify` runs 15 checks and all pass: manifest/config/layer digests match bytes, `User=10001:10001`, no ESLint/Vitest/Prettier/drizzle-kit/tsx/vue-tsc in the layer, no development TypeScript sources, `.output` present, `db/migrations` + `scripts/db-migrate.mjs` present, no credential-shaped content in any text file, migrations applied from the extracted layer against a real PostgreSQL 18.6, and the image's own `CMD` serving `/api/health` **200** and `/api/ready` **200**. **Still blocked:** the kernel-namespace start (`docker run`) and therefore a registry digest, because this host has no Docker daemon (`docker`/`podman` absent, no `/var/run/docker.sock`), no capabilities for a nested runtime (`unshare -Ur` → `CapEff=0`), and no reachable registry (`registry-1.docker.io` → connect failure). The CI workflow remains uncommittable with the current token (no `workflows` permission). Required action: run `docker build`/`docker run` on a Docker-capable runner and record the registry digest; the artifact digest above is reproducible but is **not** a registry digest.
8. **Migrations controlled** — **Verified & passing**. Apply-from-empty and apply-over-previous succeed; an induced mid-migration failure exits 1, rolls back all DDL, records nothing, leaves the prior schema readable, and a fixed retry applies exactly once; a repeat run is a no-op. The documented recovery procedure exists (`MIGRATIONS.md`); the backup-restore branch of it is Phase 9 work.
9. **Repeatable workflows** — **Verified & passing**. `pnpm test:all` was run repeatedly (30 tests each time) and each run creates and destroys its own PostgreSQL cluster/database (tests never touch a persistent developer database). Unit and integration suites both pass twice in a row.
10. **Compose foundations** — **Verified & passing for definition validity; blocked for execution.** *(Re-assessed after Phase 1 follow-up.)* `pnpm compose:check` runs 26 structural/semantic checks: both files parse and merge with the intended precedence, PostgreSQL and MinIO keep named volumes and health checks, secrets are required from the environment (`:?`) with no defaults, infrastructure ports bind `127.0.0.1` only, both files share the `dorehami` project name, and the production overlay pins the app image by digest, runs migrations as a one-shot `restart: no` service on the **same** image, sets `read_only`, `cap_drop: ALL`, `no-new-privileges`, a `service_healthy` dependency and an `/api/ready` health check. With `--schema` both files also validate against the official Compose Specification JSON Schema (draft 2020-12) — 28/28 pass. **Still blocked:** `docker compose up/down`, network behaviour, and named-volume persistence across recreation — they need a Docker daemon, which this host does not have. Two real defects were found and fixed while doing this: `compose.prod.yaml` used `!reset` (invalid YAML, and impossible with a merge key) and neither file defined a network, so the app could not resolve `postgres`.
11. **Deployment parity** — **Verified & passing at artifact level; blocked for a real stack.** *(Re-assessed after Phase 1 follow-up.)* `pnpm deploy:drill` executed the documented sequence end to end without a daemon: build v1 → publish by digest into a content-addressed local registry → migrate with the image's own runner → start the image's `CMD` against a real PostgreSQL 18.6 → `/api/health` and `/api/ready` both 200 → build and deploy v2 (distinct digest) → migrate again, idempotently (`appliedBefore=1`, `appliedNow=1`) → **roll back to v1's known-good digest** → health/readiness 200 again, still `User=10001:10001` → assert that migration bookkeeping and application data survived (`drizzle.__drizzle_migrations` = 1, `app_meta.schema_baseline` = `phase-1-foundation`). 16/16 checks pass. **Still blocked:** the same parity on a real Compose stack (image pull, container recreation, volume persistence) — requires a Docker daemon and a registry; see AC-P1 7 and 10.
12. **Scope discipline** — **Verified & passing**. The Phase 1 diff contains no auth, profiles, events, communities, posts, messaging, notifications, organizer/admin features, product screens or product-domain tables; the only route is a framework placeholder, and the only migration creates `app_meta`.
13. **Docs match reality** — **Verified & passing**. Setup/ops docs, the version matrix (ADR-0001/0003), the E-1 outcome (ADR-0018 + `IMAGE-WORKFLOW.md`, including what was *not* verified) and this status reflect what was executed.

**Net result (Phase 1 follow-up):** 10 of 13 criteria fully verified; AC-P1 7, 10
and 11 are verified to the limit of a daemon-less host and each still has one
explicitly blocked remainder — `docker run`, `docker compose up`, and a
registry-pull deployment — all of which require the same missing external
resource (a Docker daemon with registry access). They are reported as **verified
for the artifact, blocked for container execution**, never as fully passing, and
the exact commands a Docker-capable host must run are listed in
`docs/operations/IMAGE-WORKFLOW.md` §2.

## Critical journeys (must all pass as e2e, both locales where applicable)
J1 register · J2 OTP signup + onboarding · J3 join + post · J4 organizer create recurring event + cancel one occurrence · J5 DM within rules · J6 admin review + moderation (USER-FLOWS).


## Phase 2 design-system acceptance (AC-P2) — evidence

Status after Phase 2 (2026-11-28). Every item names the command that proves it;
all were executed on the production build from this commit.

1. **Central tokens** — **Verified & passing.** `app/assets/css/tokens.css` holds
   primitive + semantic layers for both themes and is the only source of colour,
   type, spacing, radius, shadow and motion; Tailwind consumes it via
   `@theme inline`. `pnpm tokens:check` (12 checks) asserts that every required
   token resolves in **both** themes, that 18 documented pairs meet WCAG 2.2 AA
   (4.5:1 text, 3:1 non-text), and that `app/config/brand.ts` still matches the CSS
   tokens it mirrors.
2. **Persian typography** — **Verified & passing.** Vazirmatn Variable (fa) and
   Inter Variable (la), SIL OFL 1.1, self-hosted in `app/assets/fonts/` with
   `unicode-range` splits — no third-party font host. `[lang='fa']` loosens
   leading for the Arabic script.
3. **Persian RTL + English LTR** — **Verified & passing.** Both shells render
   `dir="rtl"`/`dir="ltr"` in the **server HTML** (no flip flash); layouts use
   logical properties only; calendar arrows and tab arrow-key direction flip with
   the locale. `pnpm ui:check`: 18 page-render assertions across the 9 routes ×
   2 locales.
4. **Locale-prefixed routes + switching** — **Verified & passing.** Every route
   exists under `/fa` and `/en`; `/` 302s to the negotiated locale; each page
   carries `hreflang` alternates; the switcher is real links to the equivalent
   page (`pnpm ui:check`, 20 checks).
5. **Light + dark from the same tokens** — **Verified & passing.** Light is the
   default; `@nuxtjs/color-mode` persists light/dark/system with no transition
   flash; both themes are token-only overrides. Contrast is machine-checked for
   both (item 1) and the guide renders every component in the active theme.
6. **Component library** — **Verified & passing.** Buttons, inputs, selects,
   dialogs, dropdowns, tabs, badges, avatars, skeletons, alerts, toasts, empty
   states and error states exist as reusable components with loading, disabled,
   error and focus states; `app/pages/design.vue` demos all of them with working
   behaviour. No component is a mock-up.
7. **Responsive public layout + authenticated shell** — **Verified & passing.**
   Public shell: sticky header, desktop nav, mobile disclosure menu, mobile bottom
   tab bar (mutually exclusive with the header nav), responsive footer. App shell:
   sidebar ≥ `lg`, bottom tabs below, compact top bar. Layout is fluid
   (`clamp` gutters, `max-inline-size` container) with documented breakpoints.
8. **Accessibility basics** — **Verified & passing.** One `h1` per page, semantic
   landmarks, skip link, global consistent `:focus-visible`, keyboard-complete
   menu-button/tabs/dialog/native select/`<details>`, `aria-current` on active
   navigation, labelled controls, `role="status"`/`role="alert"` for messages,
   reduced-motion support. Checked by `pnpm ui:check` (markup assertions), not by
   a manual read-through. A full axe/WCAG audit on critical journeys remains
   AC-PLAT 21 (Phase 8).
9. **No dead buttons, fake navigation or placeholder links** — **Verified &
   passing.** Every `href` resolves to a real route or the skip link; the only
   interactive elements without a destination are real controls (theme cycle,
   filter reset, dialog, menu, tabs) that act on state. `pnpm ui:check` fails on
   `href="#"`/`javascript:` and on locale-unprefixed internal links.
10. **Production build** — **Verified & passing.** `pnpm build` completes;
    `pnpm check` (lint, strict typecheck, 36 unit tests, token check, config check,
    secret scan, build) is green; `pnpm test:integration` passes 13/13 against a
    throwaway PostgreSQL; `pnpm ui:check` 44/44 against the built server.
11. **Scope discipline** — **Verified & passing.** No authentication, sessions,
    profiles, events, communities, messaging, notifications, API business logic or
    product-domain tables. The only interactive data is display preference
    (locale cookie, theme storage) and client-side filter state. `/app` is labelled
    as a shell preview in visible copy and marked `noindex`.
