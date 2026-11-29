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
   the locale. `pnpm rtl:check` audits every Vue component for physical
   `ml-/mr-/left-/right-` utilities, unpaired horizontal translates and static
   directional icons; `pnpm ui:check` scans the rendered Persian HTML for the same
   classes (40 page-render assertions across 20 routes × 2 locales).
4. **Locale-prefixed routes + switching** — **Verified & passing.** Every route
   exists under `/fa` and `/en`; `/` 302s to Persian (the product default); each page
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
    throwaway PostgreSQL; `pnpm ui:check` was 44/44 at the Phase 2 gate and is
    **76/76** after the UI Redesign phase (the suite grew with the redesign, §AC-RD).
11. **Scope discipline** — **Verified & passing.** No authentication, sessions,
    profiles, events, communities, messaging, notifications, API business logic or
    product-domain tables. The only interactive data is display preference
    (locale cookie, theme storage) and client-side filter state. `/app` is labelled
    as a shell preview in visible copy and marked `noindex`.

## UI Redesign phase (AC-RD)

The redesign acceptance criteria. Each row names the requirement and how it is
proven; nothing here is marked passing on visual impression alone.

| # | Criterion | Status | Evidence |
| --- | --- | --- | --- |
| RD-1 | Brand primary is exactly `#ff3030`, with a full accessible system (primary/hover, accents, status, surfaces, borders, text, light + dark) | **Verified & passing** | `--brand: #ff3030` in `tokens.css`; `pnpm tokens:check` asserts the value, that the interactive fill is a different, AA-safe step, and that **21 pairs per theme** meet WCAG 2.2 AA. `ui:check` finds `#ff3030` in the shipped CSS. |
| RD-2 | Light-first theme; dark derived from the same hues | **Verified & passing** | `colorMode.preference: 'light'`; both themes are token-only overrides; contrast is machine-checked in both; the design guide renders the live values. |
| RD-3 | Persian-first: `/fa` default, no English placeholder copy, native Persian rewrite, no LTR leftovers | **Verified & passing** | Bare URL 302s to `/fa` for every browser; `tokens:check` enforces key/placeholder parity and rejects Persian values that merely copy English; `ui:check` scans 12 Persian routes for untranslated interface strings and asserts `dir="rtl"` server-side; `rtl:check` audits every Vue component for physical utilities and unpaired directional icons, and `ui:check` checks the rendered Persian classes. |
| RD-4 | Persian dates, digits and calendar interactions are native | **Verified & passing** | Jalali month grid, Persian digits in `<time>`, Saturday week start in `fa` and Sunday in `en`, `Asia/Tehran` display zone; 36 unit tests cover the calendar maths; `ui:check` asserts the fa/en digit difference. |
| RD-5 | Event discovery with photography, varied aspect ratios, category markers, editorial sections, date treatments | **Verified & passing** | `UiAppEventCard` (portrait/wide/compact), `UiAppDateBadge` (4 tones), `UiAppCategoryChip`, `UiAppRail`, editorial panels; `ui:check` asserts a mixed-composition homepage and 10 server-rendered discovery cards. |
| RD-6 | Local, replaceable image asset system; no repetition, no random stock | **Verified & passing** | `scripts/media-build.mjs` → 61 WebP variants + typed manifest; `UiAppImage` emits `srcset`; `ui:check` asserts every image on every page is responsive and that **no page repeats a media source**. |
| RD-7 | No invented backend or data-model change for visuals | **Verified & passing** | Sample content lives in `app/data/events.ts` and is imported by pages only; there is no fetch, no API route, no migration and no schema change in this phase (`git diff --stat` touches no `server/` or `db/` file). |
| RD-8 | Varied shapes without overusing gradients, glass, blobs or shadows | **Verified & passing (by construction)** | Seven radius steps, `.corner-leaf` / `.corner-arch` organic crops, circular community marks, four date-badge tones; shadows are limited to hover/floating surfaces and dialogs; no gradient is used as a surface fill (only the photo scrim and the theme-preview swatch). |
| RD-9 | One icon package, consistent stroke, no emoji or Unicode glyphs, correct RTL sizing | **Verified & passing** | `@tabler/icons-vue` behind `UiAppIcon` (one stroke width, filled variants only for selected state); `ui:check` fails if any emoji appears in the rendered interface. |
| RD-10 | Every implemented route redesigned, each with its own composition; states and controls covered | **Verified & passing** | 12 routes (two new detail routes) with distinct compositions; `ui:check` renders all of them in both locales and asserts one `h1`, landmarks, skip link and no placeholder links; empty, loading, error and success states exist as components and are exercised in the guide. |
| RD-11 | Mobile-first, RTL bottom navigation, touch targets, no horizontal overflow, desktop intentional | **Verified & passing (markup + CSS level)** | Four-tab bottom nav with safe-area padding and 68 px targets; rails scroll with snap; filters collapse into a disclosure below `lg`; the header nav and bottom nav are mutually exclusive. Horizontal overflow cannot be measured without a browser — see the limitation below. |
| RD-12 | Subtle, purposeful motion that respects reduced motion | **Verified & passing** | Token-bounded durations (120–420 ms) for hover lift, image zoom, arrow nudge, chip state, disclosure and route cross-fade; the global `prefers-reduced-motion` rule collapses durations to 1 ms. |
| RD-14 | Selected bottom navigation (Concept 4) implemented without touching other screens: white floating island, raised `#ff3030` rounded-square home tab with two decorative strokes, five destinations in RTL reading order, safe-area aware, active state not colour-only | **Verified & passing** | `AppBottomNav` rewritten; `ui:check` asserts the island class, the five destinations in order, the raised brand tile, and that the strokes are `aria-hidden` + `pointer-events-none`. Existing routes, labels and `aria-current` logic are unchanged; no other page was redesigned. |
| RD-15 | Supplied logo used for the project; one replaceable source | **Verified & passing** | `public/brand/source.png` is the original; `scripts/brand-mark.mjs` trims it and emits `mark-512.webp`, `mark-256.webp` (behind `favicon.svg`) and `touch-icon.png`. `UiAppMark` is used by the header, footer and error page; `ui:check` asserts the mark is served and present. |
| RD-16 | Every loading state uses one swappable SVG loader | **Verified & passing** | `UiAppLoader` is the only spinner (`AppButton`, `AppLoadingShell`, `/design`, discovery pending); it is an inline SVG on `currentColor`, so adopting final artwork is a one-path swap. `ui:check` checks `animate-spin` is present and the old Tabler loader glyph is not used as a spinner. |
| RD-17 | Untranslated section headings fixed and guarded | **Verified & passing** | `home.rails.*`, `home.quickFilters.label`, `common.persian` and `community.stats.*` were referenced but never defined, so `vue-i18n` printed the key path. All are defined in both locales in natural Persian, and `tokens:check` now **fails** when the app references a key that is missing from either locale (17/17). |
| RD-13 | Gates green, docs updated, single named commit, pushed | **Verified & passing** | `pnpm check` green; `tokens:check` 17/17; `ui:check` 76/76; `test:integration` 13/13; `DESIGN-TOKENS.md`, `UI-SHELL.md` and `PROJECT-STATUS.md` §0 rewritten; committed and pushed as `feat: redesign the interface around Persian-first discovery`. |

**Known limitation (not waived).** This host has no Docker daemon and no headless
browser, so this phase could **not** produce screenshots, measure rendered overflow,
or run an axe audit. RD-11's overflow clause is therefore verified at the markup and
CSS level only, and the redesign is reviewed against the live preview. A
browser-based visual and axe pass remains part of the Phase 8 launch gate
(AC-PLAT 21), not something this phase claims to have done.

## Phase 3 identity acceptance (AC-P3)

Status after Phase 3 (2026-10-14). Every row names the automated evidence; none is
marked passing on inspection alone. The AC-AUTH lines above are the product-level
criteria these rows decompose; AC-AUTH 5 is explicitly **partial** because this
phase ships the API, not the interactive screens (see §8.5 of API-CONTRACTS).

| # | Criterion | Status | Evidence |
| --- | --- | --- | --- |
| P3-1 | OTP login completes end-to-end against a real PostgreSQL with a real HTTP pipeline, and the mock provider cannot be selected in production | **Verified & passing** | `tests/integration/auth-otp.test.ts` (13 tests: request → verify → cookie → `GET /me`); `tests/unit/config.test.ts` rejects `SMS_PROVIDER=mock` in production and names the variable. The real Kavenegar transport is exercised only through an injected `fetch` (`tests/unit/sms.test.ts`: success, HTTP error, vendor status ≠ 200, unparseable body, network error); **no live Kavenegar account was available**, so no real SMS was sent — recorded as an external prerequisite, not waived. |
| P3-2 | Expired, replayed, brute-forced and rate-limited codes are rejected with stable codes; lockout after 5 attempts; cooldown enforced | **Verified & passing** | `auth-otp.test.ts`: expiry via an injected clock, replay → `OTP_NOT_FOUND`, wrong code counts an attempt and returns `attemptsRemaining`, five wrong guesses lock the challenge, resend inside 60 s → `429 OTP_COOLDOWN` + `Retry-After`, per-phone budget → `RATE_LIMITED`, provider failure → `502` with no challenge row. The lockout survives a fresh challenge because failed guesses spend the per-phone verify budget. |
| P3-3 | Logout revokes the session server-side; login rotates the token | **Verified & passing** | `auth-profile.test.ts`: after `logout-all` both cookies answer `401` and no live rows remain; a password-set on one device revokes the other device's row. `auth-otp.test.ts` asserts the database stores a hash, never the token, and that a replayed cookie cannot be forged (`401`). |
| P3-4 | Optional password set/change works with hashing per baseline; password login is rate-limited | **Verified & passing** (with the scrypt deviation recorded in SECURITY-BASELINE §10) | `auth-profile.test.ts`: set (10-char minimum enforced), login, change with the current password only, old password rejected, `PASSWORD_NOT_SET`, constant answer for unknown phone / no password / wrong password. `auth-crypto.test.ts`: scrypt hash shape, per-password salt, malformed/oversized rows return false. Login limit enforced in `auth/password.post.ts` (`password:login` bucket). |
| P3-5 | Onboarding (name + interests + city + privacy defaults) is completable in fa and en | **API verified; interactive UI not built in this phase** | `POST /me/onboarding` is locale-independent and atomic: unknown city/category slug or duplicate name rejects the whole call, interests 1–10, privacy defaults to `participants-only` (`auth-profile.test.ts`). The Persian/English **screens**, RTL keyboard path and live-region behaviour are not part of this build; no UI acceptance is claimed. |
| P3-6 | No client-supplied identity or role is trusted anywhere | **Verified & passing** | Every `/me` route resolves the user from the session cookie; strict schemas reject `userId`, `status`, `isPlatformAdmin` with `400` (`auth-profile.test.ts`). No service exports an `update(userId)`-style entry point for another user. |
| P3-7 | No cross-user profile or session access | **Verified & passing** | `auth-profile.test.ts`: another user's non-public profile → `404`, `hidden` → `404`, suspended → `404`, anonymous → `401`; a foreign session id cannot be revoked (`404`) and the victim's session still works; the public shape carries no phone, locale, password state or admin flag. |
| P3-8 | OTPs, passwords, tokens and provider secrets never appear in responses, logs or storage | **Verified & passing** | `auth-otp.test.ts`: the code is absent from the response and stored only as an HMAC; the session token is absent from the row set. `sms.test.ts`: thrown errors exclude the code and API key. `auth-profile.test.ts`: password hash ≠ password, the session list omits token/IP. Logging passes only event names and provider codes. |
| P3-9 | No silent mock fallback; production rejects mock or unconfigured SMS | **Verified & passing** | Production boot fails without `SESSION_SECRET`, without `SMS_PROVIDER`, with `mock`, or with `kavenegar` and no key (`config.test.ts`). Outside production a requested `kavenegar` without a key answers `503` instead of using the mock (`server/utils/http.ts`). A provider failure returns `502`, never success. |
| P3-10 | Account deletion requires re-authentication and blocks the account immediately | **Verified & passing** | `auth-profile.test.ts`: password path requires the current password; password-less path requires a fresh `account_deletion` OTP plus a 10-minute HMAC marker bound to that user (tampered, cross-account, expired and unverified markers all `401`); success revokes every session, blocks OTP and password login, hides the profile, and keeps the row/audit entry until anonymization. |
| P3-11 | Gates green and docs updated | **Verified & passing for this host** | `pnpm typecheck`, `pnpm lint`, `pnpm build`; `pnpm test:unit` **76/76**; `pnpm test:integration` **42/42** on a throwaway PostgreSQL 18.6. `.output` was also started and driven through the full OTP → onboarding flow against a migrated database. `pnpm check` and the UI/token suites are re-run before the commit. |

## Phase 4 event acceptance (AC-P4)

Status after Phase 4 (2026-10-14). The AC-EVENT lines above are the product-level
criteria; this table decomposes them and records what is **not** proven.

| # | Criterion | Status | Evidence |
| --- | --- | --- | --- |
| P4-1 | Public discovery needs no login; search + category/city/time/format filters return only published content; Persian/Arabic variants match | **Verified & passing** | `tests/integration/events-organizer.test.ts` seeds published, draft and cancelled events: anonymous `GET /events` returns only published; `city`/`category`/`format` filters each narrow to one; ZWNJ, Arabic-yeh and Arabic-kaf variants match the same event; `from=2026-02-30` is a `400`; `pageSize=1` reports `total`/`hasMore`; drafts `404`. Both locales render results in the first HTML (`pnpm ui:check`: discovery has 9 real event links). |
| P4-2 | Event page shows localized date/time, format/location, capacity, organizer; cancelled occurrences are marked and unregistrable | **Verified & passing; community link completed in Phase 5 (P5-4)** | SSRs `/fa/events/rooftop-tea` and the `en` route: Jalali/Persian digits vs Gregorian, `Asia/Tehran` zone label, capacity `n از m`, organizer, cancelled banner and disabled action. `events-organizer.test.ts` keeps a cancelled event reachable while removing it from discovery. **Community↔event linking was absent in Phase 4** and is now implemented organizer-only via `PUT /me/organizer/events/:id/community` (ERD §5, API-CONTRACTS §10.5, P5-4). |
| P4-3 | Capacity is never exceeded under concurrency; duplicates return `ALREADY_REGISTERED` without a second row; retries are safe | **Verified & passing** (12 parallel, not 50) | `events-registration.test.ts`: 12 parallel registrations for capacity 5 → exactly 5×`201`, 7×`EVENT_FULL`, counter = confirmed rows; repeat registration and caught unique-violation → `ALREADY_REGISTERED`; anonymous → `401`; organizer cannot register for their own event; draft → `409`. |
| P4-4 | Attendee cancellation frees a seat immediately; capacity below confirmed count is rejected | **Verified & passing** | Same file: cancel → `cancelled_by_user`, seat resold, second cancel idempotent, outsider `DELETE` → `404`, started occurrence → `REGISTRATION_CLOSED`. `events-organizer.test.ts`: capacity cut below registrations → `CAPACITY_BELOW_REGISTRATIONS`; stale occurrence revision → `REVISION_CONFLICT`. |
| P4-5 | Recurrence materializes per rule in the event zone; cancelling one occurrence leaves the others registrable; series cancellation affects future only | **Verified, with a documented gap** | Unit: daily/weekly/monthly, weekly anchoring, monthly skip, count/until, spring-forward, 183-day horizon and 366 cap. Integration: per-occurrence cancel does not touch siblings; series `PUT` recreates unregistered/un-pinned slots and pins registered or individually edited ones; event cancel flips future occurrences to `cancelled` and notifies registrants. **No background top-up job exists**, so a series does not extend past its stored horizon (ADR-0007). |
| P4-6 | ICS imports into two mainstream calendar apps with correct times | **Partial — file verified, import not performed** | `tests/unit/events-ics.test.ts` pins UTC `DTSTART`/`DTEND`, stable `UID:<occurrenceId>@dorehami`, escaping, CRLF/folding expectations; the live endpoint returns `text/calendar` and omits `online_url`. No calendar application was available in this environment, so the two-app import is a manual follow-up, not waived. |
| P4-7 | No attendee phone numbers or personal data leak to organizers or public pages | **Verified & passing** | `events-registration.test.ts`: anonymous and non-registrant payloads have `joinUrl: null`; the attendee list is organizer-only, hides `attendee_list_visibility = hidden`, and never contains `+98`; integration queries assert the phone never appears. Organizer content edits notify registrants without the join URL. |
| P4-8 | Public UI is API-driven (no sample events), fa/en and RTL, with loading/empty/error states | **Verified & passing for home, discovery, calendar, event detail, organizer and registrations** | These pages call `/api/v1/events`, `/calendar`, `/events/:slug`, `/me/organizer*` and `/me/registrations`; the demo import was removed from them. Empty states explain the absence and offer a next action; failed actions surface localized messages. `pnpm ui:check` 87/87 over both locales, RTL/LTR, one `lang`/`dir`, no untranslated English labels, no emoji. `/communities` and `/about` remain Phase 2 presentation content and are **not** claimed. |
| P4-9 | Gates green on this host | **Verified & passing** | `pnpm check` (lint/typecheck/unit/tokens/config/secrets/build), `pnpm test:integration` (Phase 3 + Phase 4 suites), `pnpm ui:check` 87/87, and a built `.output` server driven through OTP → registration → organizer flows against PostgreSQL 18.6. No Docker/CI run (unchanged from Phase 1). |

## Phase 5 community and social acceptance (AC-P5)

Status after Phase 5 (2026-10-14). Product-level AC-COMM, AC-DM and AC-EVENT 7
are decomposed here; the table records what is proven and what is not.

| # | Criterion | Status | Evidence |
| --- | --- | --- | --- |
| P5-1 | Community create → publish → discover, with review for non-established accounts | **Verified & passing** | `communities.test.ts`: create as founder, publish for an established organizer, public `by-slug` read, non-member PATCH `403`, and a non-established organizer's community goes to `pending_review` until admin approval. `GET /communities` filters q/city/category and sorts; the UI syncs filters to the URL. |
| P5-2 | Join/leave/post/comment/react/report enforce membership server-side (BOLA) | **Verified & passing** | Same file: open join is active, approval join is pending until a manager decides; anonymous/outsider writes `401`/`403 membership_required`; post/comment/reaction author vs manager scopes; hide/remove/restore; a non-member cannot moderate. `social-privacy.test.ts` adds report target visibility and admin-only queue. |
| P5-3 | One manager cannot orphan a community; last manager cannot be removed | **Verified & passing** | `communities.test.ts`: sole manager leave → `409 sole_manager_must_appoint_successor`; appoint second manager, demote → `409 last_manager`; transfer ownership; sole manager with no other active member archives. |
| P5-4 | Archiving keeps events and registrations and only clears the link | **Verified & passing** | Same file links an event, archives the community, then reads the event: still published, registration count intact, `community: null`. Archived community answers `409` on write. |
| P5-5 | DMs are participant-only; initiation requires shared context; block blocks sends invisibly | **Verified & passing** | `social-privacy.test.ts`: cold DM `403 shared_context_required`; context via shared published community; participant read/message `200`; third user `404`; block makes both directions fail `403 interaction_blocked` while history stays readable and the blocked user sees no block flag; unblock restores. |
| P5-6 | Reports are deduplicated, target-checked and admin-only | **Verified & passing** | Same file: hidden target `404`; duplicate open report returns the same id; non-admin queue `403`; admin resolves `under_review` / `resolved_action_taken`; report of a private message works only for its participants. |
| P5-7 | Media uploads are byte-sniffed, size-capped and role-scoped; reads re-check visibility | **Verified & passing** | `media.test.ts`: synthetic PNG accepted, metadata + signed URL; SVG, spoofed MIME, oversized and non-manager uploads rejected; only uploader deletes; content route `404` for a draft community's cover. `media-validation.test.ts` pins magic-byte detection and signed-URL expiry. |
| P5-8 | Community pages are API-driven, fa/en and RTL, with empty/error states | **Verified & passing for implemented pages** | `/communities`, `/communities/[slug]`, `/communities/new`, `/communities/[slug]/manage`, `/messages` and the organizer event community-link section call the API; sample community data is gone. `pnpm ui:check` **96/96** over both locales, RTL/LTR, one h1/main/skip link, no dead hrefs, no untranslated English labels; it also asserts that the seeded community detail (not its discovery parent) and the creation form render, and that anonymous management answers `404`. The seeded `/manage` page renders for a manager session (200) and answers `403` for a non-manager and `404` anonymously; the underlying edit, cover, member and archive calls are covered by integration tests, not by a browser click-through. |
| P5-9 | Gates green on this host | **Verified & passing** | `pnpm check` (lint, typecheck, 104 unit, tokens 17/17, config, secret scan, build), `pnpm test:integration` **76/76**, `pnpm ui:check` **96/96**, built `.output` served against PostgreSQL 18.6 and exercised through OTP → community → post → DM → block → report. No Docker/MinIO or CI run (unchanged). |
| P5-10 | Admin moderation of community content and community review | **API verified; no admin queue UI** | `communities.test.ts` covers pending → approve; `social-privacy.test.ts` covers report resolution; admin content moderation is tested through the real admin route (manager `403`, admin hide/restore). The admin **screens** are not built in Phase 5, so no UI claim is made. |
| P5-11 | Media against real MinIO and public SEO derivatives | **Not verified in this environment** | No Docker daemon/registry; the MinIO adapter is covered only by config tests and the storage port contract, and public covers are app-mediated. Recorded as a deployment follow-up in ADR-0011. |

## Phase 6 notification and PWA acceptance (AC-P6)

Status after Phase 6 (2026-10-14). AC-NOTIF 16–17 and AC-EVENT 11/AC-AUDIT 29 are
decomposed here. Browser-only behaviour is marked as such; no install or push was
claimed from a headless environment that does not exist.

| # | Criterion | Status | Evidence |
| --- | --- | --- | --- |
| P6-1 | Every defined trigger creates an in-app notification | **Verified & passing** | The 18 types in DOMAIN-MODEL §8 are written by the existing event, registration, community, post and message flows; `events-registration.test.ts`, `events-organizer.test.ts`, `communities.test.ts` and `social-privacy.test.ts` assert the notifications they own. `notifications-push.test.ts` adds registration confirmation with `eventTitle`, unread count and read state. |
| P6-2 | Preferences default on, persist per type, and reject unknown/duplicate types | **Verified & passing** | `GET /me/notification-preferences` returns all 18 with defaults; `PUT` persists one type and returns the full set; unknown type and duplicate type are `400`; anonymous is `401`. |
| P6-3 | Disabling a type stops new pushes and skips an already-queued delivery | **Verified & passing** | Two integration tests: a muted type produces zero `push_deliveries`; a delivery queued before muting is exhausted at dispatch with `last_error=preference_disabled` and the provider is never called. In-app notification still exists in both cases. |
| P6-4 | Read/unread state is durable, account-scoped and idempotent | **Verified & passing** | `POST /notifications/read` with one id → `updated: 1`, unread count `0`, `readAt` set; repeating → `0`; another account marking the same id → `0`. Mark-all is the empty body path. |
| P6-5 | Push subscription lifecycle: register, refresh, list without keys, reject cross-account endpoint, unsubscribe | **Verified & passing** | `201` then `200` for the same endpoint; list returns endpoint/status and the serialized response contains neither `p256dh` nor `auth`; another account gets `409 endpoint_taken`; `DELETE` sets `revoked` and revokes pending rows. |
| P6-6 | Provider failure never breaks registration/update and is recorded honestly | **Verified & passing** | `notify()` only writes rows; the provider is called by the outbox worker. `notifications-push.test.ts` forces HTTP 500: the registration already succeeded, the delivery stays `pending` with `attempts=1`, `last_error=http_500`, and retries at +60 s. Third failure is `exhausted` with no `sent_at`. |
| P6-7 | A push is never recorded as delivered without provider confirmation | **Verified & passing** | Only the `result.status === 'sent'` branch sets `sent_at`/`status=sent`, after `web-push` returns 2xx. The documentation states this is acceptance by the push service, not user sight. No UI or API exposes a "delivered" claim. |
| P6-8 | 404/410 revokes the subscription and stops future deliveries | **Verified & passing** | Forced `gone` → delivery `exhausted`, subscription `revoked` with `revokedAt`; a later registration creates no delivery for that subscription. Revoking a subscription also exhausts any other pending rows. |
| P6-9 | Notification and push content cannot leak private data or become an unsafe link | **Verified & passing** | `push-content.test.ts`: message push contains no body/sender even when planted in the payload; event title only; unknown type falls back safely. `safeLinkPath` rejects scheme-relative, absolute, backslash and control-character paths. `sw.js` accepts only a same-origin path starting with `/` and no `//`/backslash. Existing privacy assertions on `{ conversationId }`, count-only organizer payloads and masked `onlineUrl` remain green. |
| P6-10 | PWA manifest, install icons, service worker and offline fallback ship and are served correctly | **Verified & passing (static/server level)** | `ui:check` asserts `standalone`, `/fa/app`, 192/512/maskable manifest icons, a 200 PNG at 512px, revalidated `sw.js`, the manifest link and Apple touch icon, and a bilingual 200 `/offline.html`. `pwa-assets.test.ts` pins PNG dimensions and the cache allowlist. A real Chromium install prompt and iOS Add-to-Home-Screen were **not executed** (no browser); that is a manual release check. |
| P6-11 | Service worker never caches auth, API, DMs, notifications, organizer/admin or private media | **Verified & passing (code/static)** | `sw.js` returns early for non-GET, `/api/` and `/dev/`; HTML is cached only for the public allowlist; app/notifications/organizer/messages/admin/login/auth are outside it; `ui:check` and `pwa-assets.test.ts` fail if the allowlist starts including `/app`. Browser cache inspection was not possible here. |
| P6-12 | Clear offline status and honest offline behaviour | **Verified & passing (component/static)** | A client-only `LayoutOfflineBanner` reacts to `online`/`offline`; the fallback page says private data is unavailable; `ui:check` fetches it. Real network-offline navigation is a manual release check. |
| P6-13 | Calendar export includes documented reminder behaviour and no private data | **Verified & passing for the file; import still manual** | `events-ics.test.ts` adds `VALARM/TRIGGER:-PT60M` and `X-DOREHAMI-REMINDER`; the existing test keeps UTC stamps, stable UID and no join URL. No calendar application is available, so AC-EVENT 11's two-app import remains a manual follow-up (unchanged). Dorehami sends no reminder push; API-CONTRACTS §11.3 records the policy. |
| P6-14 | Gates green on this host | **Verified & passing** | `pnpm check` (lint, typecheck, **116 unit tests / 17 files**, tokens 17/17, config, secret scan, production build), `pnpm test:integration` **84/84 (10 files)** on throwaway PostgreSQL 18.6, `pnpm ui:check` **106/106**, production `.output` built and migrated. No Docker/CI/browser run (unchanged). |

**Known limitation (not waived).** No headless browser and no real push service
endpoint exist in this environment. The provider is the documented port double for
failure/retry tests; install prompts, service-worker lifecycle, actual background
push delivery and iOS Safari behavior require a Phase 8 device pass. The static
checks prove what ships, not what a browser does with it.


## Phase 7 organizer-workspace and administration acceptance (AC-P7)

Status after Phase 7 (2026-10-14). Every management page is backed by the API and
PostgreSQL; there are no placeholder actions or sample statistics. Payments, paid
tickets, refunds and settlements remain **out of scope and absent**.

| # | Criterion | Status | Evidence |
| --- | --- | --- | --- |
| P7-1 | Organizer can edit its own profile; another account cannot | **Verified & passing** | `organizer-admin.test.ts`: owner `PATCH /me/organizer` → `200` and changed name; a non-organizer → `403`. The public profile route never exposes the admin review note. |
| P7-2 | Verification request is owner-scoped and admin-decided | **Verified & passing** | `POST /me/organizer/verification` moves `unverified → pending` once (idempotent repeat), writes exactly one `organizer.verification_requested` audit row, appears in the admin pending queue, and an admin `verify` decision writes one `organizer.verified` row without storing the review note in audit metadata. |
| P7-3 | Event create/edit/publish/cancel and recurring management remain functional | **Verified & passing** | Phase 4 suite (11 tests) still green. Phase 7 adds review gating: a `new`-trust organizer's publish returns `pending_review` and the event is a public `404` until approval. Existing recurrence/occurrence tests remain unchanged. |
| P7-4 | Registration overview shows honest counts and respects attendee privacy | **Verified & passing** | `organizer-admin.test.ts`: two confirmed registrations yield `confirmed=2`; an attendee with `attendee_list_visibility=hidden` is excluded from names and counted in `hiddenCount`; response has no `+98` phone; a different organizer gets `403`. No user id, DM body or export is returned. |
| P7-5 | Community management is membership-scoped | **Verified & passing** | `GET /me/organizer/communities` returns only communities with an active `manager` membership; the Phase 5 manager tests still pass; community publication honours the Phase 7 review setting. |
| P7-6 | Every admin page and API enforces server-side authorization | **Verified & passing** | `organizer-admin.test.ts` calls nine admin read routes anonymously (`401`) and as a signed-in non-admin (`403`), and attempts a non-admin suspension (`403` with no audit row). The admin UI calls the same routes; SSR turns a failed admin fetch into `404`, so a non-admin never sees the shell. |
| P7-7 | Dashboard uses real database counts, not fake statistics | **Verified & passing** | `GET /admin/dashboard` returns counts derived from the tables plus 10 recent audit rows; the test asserts live totals after creating a user/event. The UI renders those values and shows labels rather than fabricated trends. |
| P7-8 | Account suspension ends sessions, cancels future registrations and is reversible | **Verified & passing** | Integration test: session `401` after suspension; registration becomes `cancelled_by_event`; occurrence count decrements; organizer notice is count-only and contains no attendee phone; restore allows OTP sign-in again; cancelled registrations are not recreated. Self-suspension `400`; another platform admin `409`. |
| P7-9 | Organizer capability suspension is separate from account suspension | **Verified & passing** | Suspended organizer gets `403 ORGANIZER_SUSPENDED` on workspace routes while the public event stays `200`; restore returns access; both actions write one audit row. The account can still use non-organizer features. |
| P7-10 | Administrative and moderation actions are audited; audit never contains secrets or free text | **Verified & passing** | The audit writer rejects password/token/authorization/cookie/OTP/phone-shaped keys and free-text `reason/note/details/body/summary` (unit tests). Integration tests assert one row per suspension/verification/moderation/taxonomy/settings action, no reason text in metadata, and no phone/IP/session value in the admin feed. |
| P7-11 | Reports and moderation actions work from an admin queue | **Verified & passing** | `organizer-admin.test.ts` creates a post report, sees its safe excerpt in `/admin/reports`, hides the post via the existing content route, resolves the report, and finds one `community.post_hide` and one `content.report_resolved` audit row. A `message` target is represented as a private-message label with no body. |
| P7-12 | System settings are explicitly defined and non-secret | **Verified & passing** | `system_settings` stores only the two documented boolean review switches (default false). The service registry rejects unknown keys/types; the migration test applies `0005`. No payment/secret setting exists. |
| P7-13 | Taxonomy changes are audited and reversible without deletion | **Verified & passing** | Admin create/deactivate category and create city routes return `201/200`, write one audit row each, and deactivated categories disappear from the public catalog. Rows are never deleted. |
| P7-14 | Documentation, tests, typecheck, lint, format and production build are green | **Verified & passing** | `pnpm check` (lint, typecheck, **126 unit tests / 18 files**, tokens, config, secret scan, build), `pnpm test:integration` (98 tests / 11 files, including 14 new Phase 7 tests), `pnpm ui:check` **130/130**, `pnpm format:check`, `drizzle-kit check` and `nuxt typecheck` were run on this host. Browser-only flows (modal focus, real install) remain manual, as in Phase 6. |

**Known Phase 7 limits (not waived).** No scheduler exists for future occurrence
top-up (Phase 4 note), no bulk attendee export (deliberate), no admin editing of
event content (authorization boundary), and no payments/refunds/settlements
(scope). Real-browser click-through of every modal is not available here; the
underlying calls and authorization are covered by integration tests.

## Phase 8 security, quality and MVP acceptance (AC-P8)

Status after Phase 8 (2026-10-14). Every row was executed on this host unless the
evidence says otherwise. A dependency advisory and the absence of a browser,
Docker daemon and registry remain **release blockers**, not waivers.

| # | Criterion | Status | Evidence |
| --- | --- | --- | --- |
| P8-1 | Confirmed critical/high findings are fixed with regression tests | **Verified & passing** | OTP enumeration, soft-deleted-event upload authorization, CSRF/CORS, security headers, session idle/admin idle, account-deletion side effects, push-endpoint SSRF, plain-HTTP join links and JSON-LD escaping are fixed; each has a unit or integration test (see THREAT-MODEL Phase 8). |
| P8-2 | Auth/OTP abuse and session security | **Verified & passing** | OTP single-use/lockout/cooldown tests still pass; request shape is identical for known/unknown/suspended/deletion-pending phones; password login has per-phone and per-IP limits and a timing-equalising dummy hash; sliding idle now actually extends. |
| P8-3 | Authorization, IDOR/BOLA and resource ownership | **Verified & passing** | Existing per-endpoint two-user suites pass (events, communities, messaging, media, admin); the media organizer predicate now excludes soft-deleted events. |
| P8-4 | SQLi, XSS, CSRF, CORS | **Verified & passing** | All SQL is parameterised; the only `innerHTML` sink is JSON-LD and uses `serializeJsonLd`; cross-site mutations return `403` (ui-check) and no CORS grant exists. |
| P8-5 | Rate limiting and abuse prevention | **Verified & passing** | OTP per phone/IP, OTP verify per phone/IP, password per phone/IP, registrations, media, reports, messages, push subscriptions, and now posts/comments/reactions. |
| P8-6 | Upload validation and private media | **Verified & passing (MinIO live check blocked)** | Magic-byte whitelist, 5 MiB cap, no SVG, server keys, authorization on every byte, short signed URLs; no Docker daemon to exercise the real bucket policy. |
| P8-7 | Capacity concurrency and duplicate registration | **Verified & passing** | Twelve concurrent HTTP registrations for five seats produce exactly five confirmed; duplicate is `ALREADY_REGISTERED`; cancellation frees a seat. |
| P8-8 | Recurrence, time zones and DST | **Verified & passing** | Unit gap/fold tests and event timezone materialisation tests pass. |
| P8-9 | Privacy, account deletion and data retention | **Verified & passing for implemented retention** | Deletion cancels future seats, revokes push, hides the organizer page/name/slug immediately; `accounts:maintain` anonymises after 30 days. Content-retention policy remains a legal-review item (D-06); no compliance claim. |
| P8-10 | Blocking, messaging and conversation access | **Verified & passing** | Symmetric/silent blocks; non-participant `404`; shared context now requires an upcoming scheduled occurrence. |
| P8-11 | Admin permissions and audit logs | **Verified & passing** | Non-admin `403` on every admin route; every sensitive mutation writes one append-only row; metadata deny-list and no IP in the feed; admin idle window enforced. |
| P8-12 | Dependency and supply-chain vulnerabilities | **FAILED — release blocker** | `pnpm audit --prod`: 6 advisories (1 high, 5 moderate) through `minio`/`nitropack`; latest `minio@8.0.7` still carries the ranges and no compatible patch exists. Base Node image is tag-pinned locally; release build must pass a digest. |
| P8-13 | Secrets in source, logs, images and build artifacts | **Verified & passing for source/artifacts; image scan blocked** | `scan:secrets` and `scan:artifacts` clean; logger redaction tests; no Docker daemon for layer scan. |
| P8-14 | Accessibility and keyboard navigation | **Implemented, not measured** | Static ui-check covers one `h1`, landmarks, skip links, alt text, empty controls, language/direction, focusable theme/locale/navigation controls (137 checks). No headless browser/axe run; WCAG 2.2 AA and keyboard-only J1–J4 are **not claimed**. |
| P8-15 | Persian RTL / English LTR / theme consistency | **Verified & passing for server HTML** | Both locales render with correct `lang`/`dir`, Jalali/Gregorian differences and no untranslated chrome on the checked routes; theme control is a real button. Visual consistency needs a browser. |
| P8-16 | SEO, SSR, public/private indexation | **Verified & passing** | Canonical/hreflang/OG and JSON-LD are present; `/robots.txt` and `/sitemap.xml` exist; sitemap contains only published future events, published communities and active organizers and no admin routes; private pages send `x-robots-tag: noindex`. |
| P8-17 | Responsive behaviour and performance | **Partially verified** | Mobile navigation/bottom-bar markup is present in server HTML; local warm SSR TTFB 20–90 ms; client build 1.21 MB (491 kB gzip). No viewport rendering or Lighthouse/Core Web Vitals; AC-PLAT 20 does **not** pass. |
| P8-18 | Error/empty states and failure recovery | **Verified & passing for server paths** | 404 boundary, empty states, provider failure (502, no challenge), migration failure drill, health/readiness and backup documentation are tested; interactive retry UI is not browser-tested. |
| P8-19 | Lint, formatting, strict typecheck, unit, integration, build | **Verified & passing** | Final counts are recorded in `docs/PROJECT-STATUS.md` and SECURITY-BASELINE Phase 8. |
| P8-20 | Threat model, security baseline, acceptance criteria and project status reflect actual results | **Verified & passing** | This file, `docs/security/*` and `docs/PROJECT-STATUS.md` were updated in the same commit; unresolved high items are marked blockers. |

**AC-PLAT status after Phase 8:** 19 **verified**; 20 **blocked** (no browser/lab
measurement); 21 **blocked** (no axe/browser; static checks only); 22 **verified**;
23 **partially verified** (secret scan and missing-secret boot pass, the
restore-from-backup drill was not re-run on this host — see operations notes);
24 **verified**. AC-AUTH 1 (real Kavenegar delivery) remains unverified without
provider credentials.

## Phase 9 production deployment and release readiness (AC-P9)

Status after Phase 9 (2026-10-14). The host had no Docker daemon, registry, public
DNS, MinIO daemon or provider credentials. "Verified" means the command was run
and its result recorded; "implemented, unverified" means the artifact exists and
is statically checked but its runtime path was not executed; "blocked" means an
external dependency was absent; "deferred" means intentionally out of scope.

| # | Criterion | Status | Evidence / limitation |
| --- | --- | --- | --- |
| P9-1 | Production application image and digest tracking | **Verified for the artifact; container start blocked** | `pnpm image:build`; `image:verify` **15/15** (digests, non-root, no dev tooling/secrets, own CMD serving health/readiness against PG 18.6). Two builds from one tree produced the same `sha256:3ebc0de4…`. `release:manifest` binds digest/git/migration. No kernel-namespace container start; no registry push. |
| P9-2 | Docker Compose production configuration | **Implemented and schema-valid; runtime blocked** | `compose.prod.yaml` parsed and validated against the Compose Specification (`compose-check --schema` **42/42**). No `docker compose config/up` (no daemon). |
| P9-3 | PostgreSQL persistent storage and backup strategy | **Persistence definition verified; container recreation blocked; logical backup/restore verified** | Named `postgres-data` volume + health check; `db-backup.sh`/`db-restore.sh`; `backup:drill` **8/8** on PG 18.6 (marker, 33 tables, 6 migrations; tampered dump rejected); server-restart persistence observed. Named-volume persistence across container recreation not executed. |
| P9-4 | MinIO persistent storage and private bucket configuration | **Implemented, unverified** | Named `minio-data` volume; console disabled (`MINIO_BROWSER=off`); app creates bucket without an anonymous policy; `scripts/minio-check.mjs` asserts it. No MinIO daemon, so live bucket/policy not checked. |
| P9-5 | Nginx reverse-proxy compatibility | **Implemented and statically verified; runtime blocked** | `deploy/nginx/dorehami.conf.template`; `proxy:check` **27/27**; only 80/443 published, TLS 1.2/1.3, HSTS, ACME webroot, unknown-host reject, XFF overwrite, no query strings in logs. No `nginx -t`/live handshake. |
| P9-6 | Environment variables and secret configuration | **Verified** | `.env.production.example` placeholders only; production config gate rejects mock/memory; `scan:secrets` clean; filled env file and image-layer scan not run. |
| P9-7 | Health and readiness checks | **Verified** | Production-mode build answered `/api/health` and `/api/ready` 200 with PG 18.6; image CMD did the same; Compose gates app on readiness. |
| P9-8 | Controlled database migration procedure | **Verified** | Fresh DB applied 6 migrations; second run `6 → 6`; `deploy:drill` migration bookkeeping unchanged; Phase 8 failure drill remains green. |
| P9-9 | Backup and restore automation/documentation | **Verified locally** | Scripts + `BACKUP-AND-RESTORE.md`; actual dump/restore; checksum tamper rejection; off-host destination, encryption key custody and MinIO replication are documented but not executed. |
| P9-10 | Rollback to a previously known-good image digest | **Verified at artifact level; Compose/registry blocked** | `deploy:drill` **16/16** v1→v2→v1, health/readiness, non-root, unchanged migrations. No real registry pull/Compose rollback. |
| P9-11 | Structured logging and basic monitoring | **Implemented; live monitoring unverified** | Pino JSON + redaction; bounded Docker logs; Nginx JSON; alert set documented. No monitoring provider, log shipper or alert was configured/tested. |
| P9-12 | Resource limits, restart policies, service dependencies | **Implemented and schema-valid; runtime blocked** | App/proxy/postgres/minio have `mem_limit`, `cpus`, `pids_limit`, JSON log limits; app waits for postgres+minio; proxy waits for app. No daemon to observe enforcement. |
| P9-13 | Production domain and HTTPS configuration documentation | **Implemented, unverified** | `PRODUCTION-RUNBOOK.md` DNS/firewall/certbot/ACME/reload procedure; certificate and handshake not executed (no domain/host). |
| P9-14 | Release checklist and troubleshooting guide | **Implemented** | `RELEASE-CHECKLIST.md`, `TROUBLESHOOTING.md`. |
| P9-15 | Disaster recovery procedure | **Implemented** | `DISASTER-RECOVERY.md` scenarios and recovery order; only the database-restore portion has executed evidence. |
| P9-16 | CI workflow and release validation | **Release validation verified locally; CI blocked** | `pnpm check`, `test:integration`, `backup:drill`, `image:*`, `deploy:drill`, `proxy:check`, `compose-check`, `smoke:check` pass locally. Workflow remains uncommitted because the token cannot write `.github/workflows/`. |
| P9-17 | Fresh deployment using the documented process | **Blocked** | No Docker daemon/registry/public host. The runbook is explicit; `deploy:drill` is the closest executed equivalent. |
| P9-18 | Application startup and readiness | **Verified for the process/image; not for Compose** | Image CMD and production build both 200 on health/readiness against PG 18.6; Compose startup not executed. |
| P9-19 | Database migration behavior | **Verified** | Apply from empty, idempotent re-run, migration failure drill (Phase 8), deploy/rollback bookkeeping. |
| P9-20 | Persistent data across container recreation | **Blocked** | Named volumes are declared but no container runtime. PostgreSQL data survived a server restart (not the same test). |
| P9-21 | Backup and actual restore | **Verified locally** | `backup:drill` **8/8**; real PG 18.6 dump/restore; not a production destination or host. |
| P9-22 | Image digest tracking | **Verified** | Reproducible OCI digest, manifest, Compose digest interpolation, `deploy:drill` digest addressing. Registry digest not produced. |
| P9-23 | Rollback procedure | **Verified at artifact level** | See P9-10. No real Compose/registry rollback; schema rollback remains backup-based, not down-migrations. |
| P9-24 | HTTPS/reverse-proxy configuration | **Static only** | See P9-5/P9-13; no TLS handshake or `nginx -t`. |
| P9-25 | Secret hygiene | **Verified for repository/artifact** | `scan:secrets`/`scan:artifacts` clean; image scan found no credentials; `.env.production` is host-only. Filled env and Docker layer scan not executed. |
| P9-26 | All release-blocking acceptance criteria | **FAILED — release blocked** | One High dependency advisory (F8), no real container/Compose/TLS/MinIO execution, no real provider delivery, no browser accessibility/performance proof. |

**Phase 9 outcome:** implementation is complete for this host; deployment
execution is **not** complete. The project must not be described as
production-ready until P9-17, P9-20, P9-24 and the live MinIO/provider checks pass
on an authorized host, and the dependency blocker is resolved or formally accepted.
