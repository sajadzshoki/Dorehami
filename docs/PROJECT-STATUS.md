# Project Status — Dorehami

## Current status
**Phase 9 (production deployment and release readiness) — implemented and
partially verified; the project is NOT production-ready.** See §0.7. A production
Nginx edge, digest-pinned Compose topology, backup/restore automation, release
manifest and rollback drill now exist. The Phase 9 host had no Docker daemon,
registry, public DNS, MinIO daemon or provider credentials, so a real fresh
deployment, live HTTPS/MinIO checks, container-volume recreation and real SMS/push
delivery remain **blocked**, not inferred. The Phase 8 High dependency advisory is
still a release blocker.

**Phase 8 (security, quality and MVP acceptance) — audit complete; one High
dependency advisory remains a release blocker; see §0.6.** Phase 8 fixed account
enumeration, CSRF, response hardening (CSP with per-response nonce), session-idle
and admin-idle enforcement, account-deletion side effects, push-endpoint SSRF,
plain-HTTP join links, JSON-LD escaping and stale shared-context messaging, and
added the `/robots.txt` + `/sitemap.xml` crawler contract.

Phase 6 remains in place (notification centre, per-type push preferences, push
outbox, installable PWA, offline fallback and ICS reminder).

Phases 3 and 4 remain in place (§0.1, §0.2). Phase 1's foundation and exit gate
remain as recorded in §6: 10 of 13 AC-P1 criteria verified, and AC-P1 7/10/11
verified for the artifact but blocked for container execution (no Docker daemon,
no registry, and a git token without `workflows` permission, so CI is still not
committed). Those blockers are unchanged and are not claimed as resolved by
Phase 5.

Known Phase 5 limits remain (documented, not silent): the **MinIO adapter has not
been run against a live bucket** (no Docker daemon), public covers are app-mediated,
there is no image-derivative or orphan sweep job, and admin moderation has **no
queue UI**. Phase 6 adds its own honest limits: no headless browser, so a real
install prompt, service-worker lifecycle and background push were not executed; no
live push service was called (the provider port double drives retry tests); and
ICS import into two calendar apps remains manual. Phase 7 still has no scheduled
occurrence top-up job, no bulk attendee export, no admin event-content editing and
no second-approver workflow. Payments, paid tickets, refunds and settlements
remain explicitly out of scope. `scripts/seed-dev.mjs`
seeds two events and one community into a **non-production** database only.

## 0. UI Redesign phase — Persian-first discovery interface (implemented)

The UI Redesign phase replaced the Phase 2 surfaces with a product-feeling,
Persian-first discovery experience on the existing foundation. It is **not** a
rebuild: routes, architecture, the token/contrast approach, locale routing,
component contracts and the database layer are unchanged.

What changed:

- **Identity** — the brand colour is `#ff3030`. The identity tone and the
  interactive fill are separated so AA holds: `--brand` is `#ff3030` (marks, date
  badges, large display type) and `--accent` is `#c81e1e` (5.74:1 with white).
  Eight category hues give events and communities their own colour.
- **Persian first** — `/fa` is the default; all copy was rewritten natively in
  both locales (352 keys, parity and no-copy checks in `tokens:check`). Vazirmatn
  is declared before Inter so Persian copy always gets Persian shapes while Latin
  digits keep a UI face. RTL uses logical properties throughout; calendar, rail and
  “see all” arrows flip with direction.
- **Local imagery** — 10 generated photographs in `public/media/raw/` are cropped
  by `scripts/media-build.mjs` into 61 WebP variants across four art directions
  (`wide`, `card`, `tall`, `square`) at three widths, with a typed manifest at
  `app/data/media.generated.ts`. `UiAppImage` renders `srcset`/`sizes` and owns the
  aspect ratio. No page repeats a photo. Replacing the photography with real event
  media means dropping files in `raw/` and rebuilding — no component changes.
- **Composition** — every implemented route has its own layout: a discovery hero
  with a live event card, a featured row plus a compact list, a category grid, a
  horizontal rail, an online/community split, a dark “how it works” band and an
  editorial close on the homepage; a mosaic with a sticky filter column on
  discovery; a month grid with per-day category dots and a day panel on the
  calendar; a full-bleed photo header with a sticky booking panel on event detail;
  featured blocks and circular community marks on communities; and two new detail
  routes (`/events/[id]`, `/communities/[id]`).
- **Icons** — one library (`@tabler/icons-vue`, 24px grid, 1.75 stroke, ~70 named
  glyphs plus filled states). No emoji, no Unicode glyphs as icons, no second icon
  set.
- **Sample content** — `app/data/events.ts` holds 12 events and 8 communities with
  invented names, clearly labelled as samples in the UI. It is presentational only:
  no fetch, no persistence, no API change, no data-model change.

Numbers: `pnpm check` green (lint, typecheck, 36 unit tests, tokens, config, secret
scan, build); `pnpm tokens:check` 17/17 including **21 contrast pairs per theme**;
`pnpm ui:check` **76/76** over 12 routes × 2 locales; `pnpm test:integration` 13/13.

Deliberate limits **at the time of that phase**: no authentication, session,
profile, event persistence, community, message, notification, API business logic or
product-domain table. (Authentication and profiles landed afterwards in Phase 3,
§0.1; events/communities/messaging remain out of scope.)
`/app` remains a labelled shell preview (visible copy + `noindex`). There is no
headless browser in this environment, so the checks assert server-rendered HTML and
the shipped CSS rather than screenshots; visual review happens against the live
preview.

Design rationale: `docs/design/DESIGN-TOKENS.md` and `docs/design/UI-SHELL.md`.

## 0.1 Phase 3 — authentication, profiles and onboarding (implemented)

Phase 3 adds the identity slice on top of the existing foundation, with no change
to the UI shell or to Phase 1/2 behaviour.

**Data model.** Migration `db/migrations/0001_identity.sql` creates nine tables:
`users`, `user_profiles`, `user_interests`, `cities`, `categories`, `otp_challenges`,
`sessions`, `rate_limits`, `audit_logs`, with a seeded city/category catalog. The
`user_profiles.display_name_len` CHECK is `0..60` on purpose: a fresh account's row
starts empty and onboarding fills it (the API still enforces 1–60), which is what
lets account creation and profile completion be separate steps without a nullable
display name.

**What exists.**
- **OTP**: 6 digits from a CSPRNG, HMAC-stored with a per-challenge salt, 5-minute
  TTL, 5 attempts, 60-second resend cooldown, one live challenge per phone+purpose,
  per-phone and per-IP limits, and an honest `502` when the provider fails (no
  challenge is created). Only a `login` challenge may create an account.
- **Sessions**: 32-byte tokens stored as HMAC-SHA256, a new row on every login,
  idle 30 d sliding / absolute 90 d, revoke on logout, logout-all, password change,
  suspension and deletion. `GET /me/sessions` + `DELETE /me/sessions/:id` let a user
  review and revoke their own devices; another user's id answers `404`.
- **Password** (optional): scrypt (N=2^15, r=8, p=1) with a per-password salt; set
  or change requires a live session and revokes every other session; password login
  is rate-limited and gives the same answer for unknown phone, no password and a
  wrong password.
- **Profiles**: name/bio/city/locale update, interests (0–10 catalog slugs),
  onboarding (atomic, 1–10 interests), privacy per audience, public profile with
  `public` / `participants-only` / `hidden` semantics. Cross-user access answers
  `404` where a resource must not be confirmed.
- **Account lifecycle**: deletion requires the current password or a fresh
  `account_deletion` OTP plus a 10-minute HMAC marker cookie; it revokes all
  sessions, blocks both login paths and hides the profile immediately, and keeps
  the row for later anonymization (the phone is released only then).
- **Audit**: login, logout, logout-all, password set/change, session revoke,
  onboarding and deletion request each write one append-only row with actor,
  action, target and minimal metadata.

**A real defect was found and fixed during verification.** `verifyOtp`
originally threw its rejection *inside* the transaction that counted the attempt,
so PostgreSQL rolled the counter back and the five-attempt lockout never engaged;
wrong guesses also did not spend the per-phone verify budget, so a client could
re-request a challenge for unlimited tries. The transaction now commits an outcome
union and the HTTP error is thrown afterwards, and invalid/replayed guesses consume
the verify budget. The lockout and the budget are covered by
`tests/integration/auth-otp.test.ts`.

**Verification.** `pnpm test:unit` **76/76** (phone normalization, hashing,
password hashing, schemas, SMS bodies and the Kavenegar adapter via an injected
`fetch`, deletion-marker round-trip/expiry); `pnpm test:integration` **42/42** on a
throwaway PostgreSQL 18.6 (`auth-otp` 13, `auth-profile` 16, migrations 7, database
6); `pnpm typecheck`, `pnpm lint` and `pnpm build` green; the built `.output` was
started on port 3100 against a migrated database and driven through OTP → onboarding
with a populated self record.

**Deliberate limits (not waived, simply not in this phase).** No sign-in or
onboarding UI; no admin user management; the scheduled anonymization job and the
phone-release step are not implemented (deletion stops at `deletion_pending`); no
live Kavenegar account was available, so the real SMS transport is covered by an
injected-`fetch` test rather than a sent message; email, phone change and account
restore are absent.

## 1. What Phase 0.1 resolved (with evidence)
- **Version compatibility (technical, evidence-based):** npm registry metadata checked 2026-10-14 — Nuxt 4.6.1 (Node `^22.22.3 || ^24.15.0 || >=26`), @nuxt/ui 4.11.3 on Tailwind v4 (4.3.3), @nuxtjs/i18n 10.6.0, drizzle-orm 0.45.4 (`pg >=8` peer; pg 8.23.1), drizzle-kit 0.31.11, TypeScript 5.9.3 recommended over the new 7.x major. Official docker-library tree maintains PostgreSQL 14–19; **PG 17/18 recommended**, exact minor/digest pinned at Phase 1 bootstrap. Full table: ADR-0001/0003. These are ceilings from metadata, not a lockfile — Phase 1 re-verifies on bootstrap day.
- **Production image workflow:** ADR-0018 (Phase 0.1) specified Option A (`crane append`, Dockerfile-less), Option B (verified tarball fallback), and Option C (conventional Dockerfile, gated on founder approval). **Phase 0.2 update:** the founder approved Option C (see §1.1); ADR-0018 now makes the standard Dockerfile the default candidate, keeps Option A only under identical E-1 criteria, and defines the validation any selected workflow must pass. Nothing has been built or tested yet — E-1 runs inside Phase 1.
- **Migration failure/recovery:** backup → one-shot migration from the same image → app rollout; failure halts the deploy with the old version serving; forward-fix or restore; proof drill is a Phase 1 acceptance item (ADR-0004, AC-AUDIT 26).
- **Authorization/privacy:** normative permission matrix (DOMAIN-MODEL §11) and suspension/blocking/deletion semantics (§10, §12); attendee-list ambiguity resolved (never anonymous; `public` = authenticated only).
- **Event edge cases:** concurrent capacity, retries, material-change/reschedule notifications, series edits never moving registered occurrences, DST gap/fold rules, organizer suspension/deletion, community archival → events become standalone (DOMAIN-MODEL §10, ADR-0007).

## 1.1 Founder decisions recorded (Phase 0.2)
1. **D-01 → Option C (Approved).** A conventional, standard Dockerfile may be used if the Dockerfile-less approach proves insufficiently reliable, reproducible, secure, or maintainable. The Dockerfile-less approach is no longer mandatory; it remains an option only if it meets the same acceptance criteria (ADR-0018, experiment E-1). Preference: the simplest reliable, maintainable production workflow. Recorded in ADR-0018 (decision history preserved), the ADR index, ARCHITECTURE §7, both operations docs, THREAT-MODEL T-24/T-19, AC-AUDIT 25, and the roadmap.
2. **Phase 0.1 audit (Approved as documentation).** Accepts the audit work and process of Phase 0/0.1. It does **not** resolve D-02…D-15 or any legal question; each stays explicitly open at its scheduled phase. No legal requirement or regulatory compliance is asserted anywhere in this documentation.

## 2. Contradictions & risks found in the Phase 0 audit (all fixed or explicitly flagged)
1. `events.organizer_id` FK target was ambiguous (users vs organizer profile) → now `organizer_profiles(user_id)` everywhere (ERD, DOMAIN-MODEL).
2. Attendee visibility `public` conflicted with “never anonymous beyond counts” → resolved in DOMAIN-MODEL §11.
3. ERD diagram showed reactions/reports/media as loosely “polymorphic” while the text preferred explicit FKs → explicit nullable FKs + exactly-one-target checks, diagram corrected.
4. Slug policy said “unique per locale” while events carry a single content locale → single stable ASCII slug (resolves Q-13 as a technical recommendation, D-08).
5. `event_occurrences` could disagree with its series (`series.event_id ≠ occurrence.event_id`) and organizer edits had no lost-update protection → composite consistency rule + `revision` optimistic concurrency (`REVISION_CONFLICT`).
6. Organizer suspension/deletion and community deletion had no defined effect on events/registrations → DOMAIN-MODEL §10.
7. Rescheduling was unspecified (silent time edits would strand registrants) → material-change notification rules (ADR-0007, AC-AUDIT 29).
8. Blocking was simultaneously “recommended MVP”, “Open”, and absent from the ERD → single proposed design (DOMAIN-MODEL §12, `user_blocks` marked Proposed) pending founder decision D-05.
9. ADR-0016's “audit retained indefinitely” pre-judged a legal question → retention periods stay **open** (D-06); no compliance is claimed anywhere.
10. Threat model lacked supply-chain and block/suspension-bypass coverage → T-23, T-24 added.

## 3. Decision & open-question register

Priorities: **Blocker** = Phase 1 cannot start/complete · **High** = needed by the phase noted · **Normal** = decide when scheduled. "Founder approval" = a product/legal/business call, not derivable from technical evidence.

| ID | Question / assumption | Recommended decision | Reason | Consequences if adopted | Priority | Founder approval? | Docs/ADRs to change on decision |
|---|---|---|---|---|---|---|---|
| D-01 | Production image delivery | ✅ **APPROVED (founder, Phase 0.2): Option C** — a conventional Dockerfile is permitted and is the default candidate; Dockerfile-less (Option A) retained only if it passes the same E-1 criteria; simplest reliable/maintainable workflow wins | Founder lifted the no-Dockerfile constraint; standard tooling is the most maintainable path for a small team | Dockerfile becomes maintained production code; final C-vs-A confirmation waits on Phase 1 experiment E-1 evidence | **Resolved** (was Phase 1 Blocker) | **Was required — given** | Done: ADR-0018 + index, ARCHITECTURE §7, DEPLOYMENT-AND-BACKUP-PLAN, ENVIRONMENT-AND-SECRETS, T-24, AC-AUDIT 25, ROADMAP |
| D-02 | PostgreSQL major (17 vs 18) and JS driver (`pg` vs `postgres-js`) | PG 18 if the Phase 1 restore/upgrade spike is clean, else 17; one driver only (`pg` default per peer range) | Mature-but-current; driver choice affects Drizzle dialect code | Locked for MVP; upgrades become planned events | High (inside Phase 1) | No — technical | ADR-0003 |
| D-03 | Package manager + TypeScript line | pnpm via Corepack (exact pin at bootstrap); TypeScript latest 5.x (5.9.3 observed) | Nuxt-UI peer range allows TS 7, but 5.x is the conservative tooling-safe line | Revisit TS major deliberately later | Normal (Phase 1) | No — technical | ADR-0001 |
| D-04 | Organizer trust levels: promotion thresholds; what needs pre-publication review (events? communities? posts?) | Start strict-but-narrow: review **events and communities only** for organizers with <3 completed, unreported events; posts report-based only; tune with Phase 7 data | Balances safety vs supply bottleneck (risk R-5); measurable | Some friction for brand-new organizers; admin queue must exist by Phase 4/7 | High (Phase 4) | **Yes** — product policy | DOMAIN-MODEL §2; MVP-SCOPE note; ADR-0006 |
| D-05 | Is user **blocking** in MVP? | ✅ **APPROVED and implemented in Phase 5** (DOMAIN-MODEL §12/§14.3; `user_blocks` + `/blocks`) | Basic safety primitive for 1-to-1 messaging; cheap relative to retrofitting | Phase 5 scope grows slightly; blocked-send UX must reveal nothing | High (Phase 5, decide by Phase 4) | **Yes** — product/safety policy | Done: DOMAIN-MODEL §12/§14, ERD §5, API-CONTRACTS §10, USER-FLOWS J5 |
| D-06 | Legal retention: reports, audit logs, deleted accounts/content; admin access to DMs | **No retention period is asserted.** Commission legal review before Phase 8; interim engineering defaults (audit append-only retained, personal data minimized) are *not* compliance claims. Recommended product stance: admins cannot read DMs | No legal evidence exists in this repo; fabricating periods/compliance would be false assurance | Phase 8 launch gate may slip if legal review is late | High (launch gate) | **Yes** — legal/founder | ADR-0016; DOMAIN-MODEL §9; SECURITY docs (any period stated) |
| D-07 | DM initiation contexts | ✅ **Implemented in Phase 5**: shared context only (same community membership or same published event occurrence registration), no cold messaging or message-request inbox | Smallest abuse surface for “basic 1-to-1” scope | Some legitimate contacts need a shared event/community first | High (Phase 5) | **Yes** — product policy | Done: DOMAIN-MODEL §7/§14.3, API-CONTRACTS §10.3 |
| D-08 | Slug strategy (was Q-13) | Single stable ASCII slug per public resource, generated once, 301 on rename | One canonical URL family; per-locale slugs double the redirect/SEO surface | Persian titles transliterated or ID-suffixed in URLs | Normal (Phase 2) | No — technical (founder may veto for brand reasons) | ERD §3 (done); SEO-AND-PERFORMANCE §2 |
| D-09 | Launch scope: default locale, phone country scope, initial cities/categories (was Q-08); MVP events free (A-1); public communities only (A-3) | Keep provisional: `fa` default, Iran (+98) phones, free events, public communities — **founder to confirm before Phase 3 copy/UX hardens** | Everything technical works under these, but market choices are not engineering's to finalize | Wrong defaults cost rework in onboarding/discovery copy | High (Phase 2–3) | **Yes** — business | PRD §11; MVP-SCOPE §4; I18N-AND-DATE §1; ERD phone note |
| D-10 | Online-event join-link reveal; registration close time; attendee-cancellation deadline (was Q-04) | Join details to confirmed registrants only; close at occurrence start; attendee cancellation until occurrence start | Matches DOMAIN-MODEL §5 provisional policy; simplest defensible rules | Late cancellations can strand seats (no waitlist in MVP) | High (Phase 4) | **Yes** — product policy | DOMAIN-MODEL §5 (drop “provisional”); USER-FLOWS J1/J4 |
| D-11 | Age policy / minimum age (was Q-01) | **Not decided — no legal basis asserted.** Founder/legal to set before Phase 3 onboarding ships | Collecting birthdates “just in case” violates data minimization (ERD §3) | May add an onboarding gate late if required | High (Phase 3 gate) | **Yes** — legal/founder | PRD; DOMAIN-MODEL §1; ERD (only if a field is truly required) |
| D-12 | Persian term for “community”; typeface; dark tokens (was Q-07/Q-09) | Native-speaker copy review in Phase 2 picks the term; self-hosted Persian-capable font | Brand rule: native copy, never literal translation | Term change after Phase 5 is costly (routes/labels) | Normal (Phase 2) | **Yes** — brand (founder or delegated native reviewer) | BRAND; GLOSSARY; I18N-AND-DATE |
| D-13 | Sole-manager community exit (was Q-03) | ✅ **Implemented in Phase 5**: must appoint a successor manager or archive the community (cannot orphan it) | Prevents unmanageable communities and moderation gaps | Slight friction on exit; archival flow needed in Phase 5 | Normal (Phase 5) | No — technical/product default (founder may veto) | Done: DOMAIN-MODEL §6/§14.1, API-CONTRACTS §10.1 |
| D-14 | Minimal product metrics (was Q-11); CAPTCHA stance (was Q-15); ICS access mode (was Q-14) | Metrics: the four PRD §10 aggregates, self-hosted/none by default. CAPTCHA: none initially; enable only on measured abuse with a privacy-reviewed provider. ICS: authenticated download first; signed links only if calendar testing demands it | Privacy-conscious MVP; each is reversible when measured | Less early analytics visibility | Normal (Phases 6–8) | Metrics/CAPTCHA: **yes** (privacy stance). ICS: no | PRD §10; SECURITY-BASELINE §7; API-CONTRACTS §7 |

| D-15 | Onboarding interest rules: min/max selections; interests = categories or a separate list? | Require 1–10 selections (Provisional bounds); interests reference the same category taxonomy (no parallel list) | Avoids dead-end personalization and a second taxonomy to administer | Discovery ranking and onboarding copy sized in Phase 2–3 | Normal (Phase 2–3) | No — product default, founder may veto | PRD §7; ERD `user_interests`; USER-FLOWS J2 |

Earlier Q-IDs (Phase 0) map onto D-IDs above; A-4 (≤1 community per event + manager-only linking) is retained as a **technical default** in DOMAIN-MODEL §6/§11 and needs no separate decision unless the founder wants multi-community events (post-MVP candidate).

## 4. Major risks (updated)
R-1 Recurrence regeneration/DST semantics (mitigations now specified: ADR-0007 + AC-AUDIT 29–30; still Phase 4's hardest work) · R-2 SMS cost/abuse (T-13) · R-3 Image workflow underperforms (either option) → experiment E-1 compares against fixed criteria with documented fallbacks; the failure mode to avoid is an *unrecorded* workflow choice (AC-AUDIT 25, AC-P1 7) · R-4 Accessible Jalali date-picker · R-5 Review-queue bottleneck if D-04 thresholds are wrong · R-6 Single-VPS availability (accepted; ADR-0018 digest rollback + backup drills) · R-7 Persian copy quality (native review, D-12) · R-8 **NEW:** legal/retention questions (D-06/D-11) discovered late would block launch — start them during Phase 3, not Phase 8.

## 5. Phase 1 entry gate (all items required before implementation begins)

| Gate | Requirement | Status at Phase 0.2 → at Phase 1 start (2026-11-28) |
|---|---|---|
| G1 | D-01 recorded consistently (ADR-0018, ADR index, this file, roadmap, ARCHITECTURE, operations docs) | ✅ Done in Phase 0.2 (verified by cross-reference check) |
| G2 | Supported Node/Nuxt/TypeScript/package-manager/PostgreSQL/Drizzle/Nuxt UI versions selected from compatibility evidence | ✅ Closed by E-2: Nuxt 4.7.0, Vue 3.5.46, TS 5.9.3, pnpm 12.23.0, @nuxt/ui 4.13.1, eslint 10.15.0, PostgreSQL 18.6, drizzle-orm 0.45.4 + `pg` 8.23.1 (ADR-0001/0003) |
| G3 | Reproducible application-image strategy selected on feasibility/maintainability evidence | ✅ Option C selected and implemented (E-1); runtime verification of the built image is pending on a Docker-capable host (AC-P1 7) |
| G4 | Development, test, production-build, migration, deployment workflows documented | ✅ Documented (ADR-0018, ADR-0004, DEPLOYMENT-AND-BACKUP-PLAN, roadmap Phase 1); Phase 1 corrects them to as-built |
| G5 | Required external resources/credentials identified by variable name & purpose only — no real secrets anywhere | ✅ ENVIRONMENT-AND-SECRETS (names/purposes only). Phase 1 needs only: container-registry access for image push/pull and, for the scratch deploy test, a host — identified by purpose; credentials never enter this repo |
| G6 | Phase 1 scope and exclusions explicit | ✅ IMPLEMENTATION-PLAN Phase 1 (allowed scope, explicit exclusions, AC-P1) |
| G7 | Git working tree & branch checked; existing work preserved | ✅ Re-checked at Phase 1 start: branch `arena/5aecfae3-dorehami`, working tree verified byte-identical to pushed `0e897c6` before any Phase 1 file was created; no existing work rewritten |

**Remaining blockers before Phase 1:** no founder decisions remain. Outstanding are (a) founder acceptance of this Phase 0.2 record itself, and (b) the in-phase experiments below — none may be pre-claimed as passed.

### Bounded experiments carried into Phase 1 (success/failure defined; results not fabricated)
| ID | Experiment | Success criteria | Failure path | Blocks |
|---|---|---|---|---|
| E-1 | Build the scaffold's production image with the standard Dockerfile (Option C); Option A only if C fails a criterion or is shown equal-or-simpler against the same criteria | All ADR-0018 validation criteria (digest-pinned bases, frozen-lockfile build, secret-free layers, non-root start + health, same-image migration, rollback-by-digest; AC-P1 7) | Record the failed criterion in ADR-0018; evaluate the next option against identical criteria; Option B only if both fail | Image/deploy deliverables only |
| E-2 | Pin the exact version set (Node/Nuxt/TS/pnpm/Nuxt UI/Tailwind/i18n/Drizzle/driver) from re-checked registry evidence (D-02/D-03 inputs) | Frozen install + strict typecheck + production build pass on the pinned set; recorded in ADR-0001/0003 | Adjust the offending pin within the documented candidate ranges and repeat; never float versions | Declaring the scaffold complete |
| E-3 | PostgreSQL major (18 vs 17) + single Drizzle driver on a scratch instance | Connect → migrate → dump → restore succeeds (ADR-0003) | Fall back to the other major/driver and record why | Migration deliverable sign-off |
| E-4 | Migration failure drill (ADR-0004) | AC-P1 8: failure halts, state uncorrupted, previous version serves, forward-fix/restore executed | Fix migration tooling/procedure and re-run; do not waive silently | Phase 1 exit |

### Bounded experiment results (executed 2026-11-28)

| ID | Result | Evidence | Residual |
|---|---|---|---|
| **E-1** Image workflow | **Option C adopted**; artifact-level criteria **verified**, container-start criteria **blocked** | Four-stage `Dockerfile`; `pnpm image:check` (static) passes. Follow-up: `pnpm image:build` + `pnpm image:verify` reproduce the runtime image without a daemon — **two builds byte-identical** (`sha256:749f1494…c69c82`), 15/15 checks (digests, non-root `10001:10001`, no dev tooling, secret scan, migrations from the layer, `/api/health` + `/api/ready` 200). `pnpm compose:check` 28/28 (incl. official Compose schema). `pnpm deploy:drill` 16/16 (deploy → migrate → gate → rollback by digest) | `docker build`/`docker run`/`docker compose up` and a registry digest remain **blocked**: no daemon, no capabilities (`unshare -Ur` → `CapEff=0`), no reachable registry. No registry digest is claimed |
| **E-2** Version pinning | **Passed** | Re-checked registry on bootstrap day; `pnpm install --frozen-lockfile` from clean, `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm build` all pass. `eslint@10.16.0` was rejected by pnpm 12's minimum-release-age policy → pinned 10.15.0 with the reason recorded | Runtime is Node 22.22.3 on this host; production/CI pin 24.22.3 (ADR-0001) |
| **E-3** PostgreSQL line & driver | **Passed — PG 18.6 + `pg`**, 17.11 also verified | Scratch clusters on both majors: migrate from empty, `db:status` in sync, `pg_dump`/`pg_restore` round-trip preserving `__drizzle_migrations` and `app_meta` | Official Docker `postgres` image not exercised (Docker Hub unreachable here) |
| **E-4** Migration failure drill | **Passed** | `tests/integration/migrations.test.ts`: induced failure → exit 1, full rollback, no bookkeeping row, prior schema readable, fixed retry applies once, re-run is a no-op | Backup/restore branch verified in Phase 9 (`pnpm backup:drill` 8/8) |

## 6. Phase 1 exit report & Phase 2 gate

### 6.1 What exists now (as built)
| Area | Artifact | Verified |
|---|---|---|
| Runtime & package manager | `package.json` (exact pins, `engines`, `packageManager`), `pnpm-lock.yaml`, `pnpm-workspace.yaml` (`allowBuilds` allow-list) | yes |
| Framework & TS | `nuxt.config.ts` (strict TS + `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`), `tsconfig.json` (project references), `tsconfig.tooling.json` | yes |
| App surface | Phase 1 kept a placeholder route; **Phase 2 replaced it** with the public shell, nine routes in two locales, and the design system (see §0) | yes |
| Config boundary | `server/utils/config.ts` (zod, frozen result, production fail-fast, `ConfigurationError.severity`), `server/plugins/config.ts` | yes |
| Logging | `server/utils/logger.ts` (pino, redaction list, JSON in production) | yes |
| Database | `server/utils/db.ts` (single `pg` pool + Drizzle, lazy, ping), `db/schema.ts` (empty by design) | yes |
| Migrations | `db/migrations/0000_foundation.sql`, `meta/_journal.json`, `scripts/db-migrate.mjs`, `scripts/db-status.ts`, `drizzle.config.ts` | yes (drill) |
| Health/readiness | `server/api/health.get.ts`, `server/api/ready.get.ts`, `server/utils/readiness.ts` | yes |
| Image & infra | `Dockerfile`, `compose.yaml`, `compose.prod.yaml`, `scripts/image-check.ts` | static only |
| Tooling | `eslint.config.mjs`, `.prettierrc.json`, `vitest.config.ts`, `tests/{unit,integration,support}`, `scripts/{config-check,secret-scan}.ts` | yes |
| CI | **not committed** — full YAML preserved in `docs/operations/CI-WORKFLOW.md`; the session's GitHub token may not create workflow files (`without workflows permission`). Commands it wraps (`pnpm check`, `test:integration`, `image:check`, `compose:check`) all pass locally | no |
| Docs | `docs/operations/{SETUP,MIGRATIONS,IMAGE-WORKFLOW}.md`; ADR-0001/0003/0004/0018 updated; ENVIRONMENT-AND-SECRETS aligned | yes |

### 6.2 AC-P1 classification (detail in ACCEPTANCE-CRITERIA)
- **Verified & passing (10):** 1, 2, 3, 4, 5, 6, 8, 9, 12, 13.
- **Implemented, not verified (0)** — none left in this state.
- **Blocked by external resources (3) — narrowed:** 7, 10 and 11 are **verified for the artifact** (reproducible image, valid Compose definitions, executed rollback drill) and blocked only for **container execution** (`docker run`, `docker compose up`, registry pull/push, volume persistence). Named blockers: a Docker/Compose-capable host, a reachable container registry, and a GitHub token with `workflows` permission to commit the CI file.
- **Deferred with explicit reason (0).**

### 6.3 Phase 2 gate — status

The gate had two admissible routes: a green CI `image` job on a Docker host, or an
explicit founder waiver. **Neither is satisfiable in this environment**: CI cannot
be activated (the Git hosting token has no `workflows` permission) and no Docker
host is reachable. The gate is therefore **not satisfied by evidence**, and this
file does not claim that it is.

The user directed this session to proceed with Phase 2 after maximising Phase 1
verification, so §0 records Phase 2 as implemented while this gate remains open.
The residual risk is explicitly bounded: the parts of Phase 1 that remain
unproven are container-start and registry behaviours, and none of them is
exercised — or silently simulated — by the Phase 2 work. Before the first real
deployment, a Docker-capable host must run `docker build`/`docker run`,
`docker compose up/down` and record the resulting digest.

### 6.4 Executable verification summary (no daemon required)

```bash
pnpm check                 # lint, typecheck, 36 unit tests, tokens, config, secrets, build
DOREHAMI_PG_BIN_DIR=… pnpm test:integration   # 13 tests on a throwaway PostgreSQL
pnpm image:build && pnpm image:verify        # 15 checks; add --compare for reproducibility
pnpm compose:check                           # 28 checks with COMPOSE_SCHEMA set
DOREHAMI_PG_BIN_DIR=… pnpm deploy:drill      # 16 checks: deploy, migrate, rollback by digest
pnpm tokens:check && pnpm ui:check           # 17 + 76 checks for the design system, shells and shipped CSS
```

## Phase 0/0.1/0.2 acceptance checklist
Phase 0 criteria (brand, scope, journeys, architecture, ERD, capacity, threat model, ADRs, API/i18n/SEO, testing, roadmap, provider behavior, no implementation, explicit open questions, consistent terminology, checked links/Mermaid) remain satisfied; Phase 0.1 adds: contradictions removed (§2), registry-evidenced versions, a founder-approved image strategy (Option C) with an evidence-gated alternative, migration failure behavior, a normative permission matrix, event-domain edge semantics, new acceptance criteria AC-AUDIT 25–33, and the classified decision register (§3). Phase 0.2 adds: founder decisions D-01 (Option C) and the Phase 0.1 audit approval recorded without resolving unrelated questions, the Phase 1 entry gate (G1–G7), explicit Phase 1 scope/exclusions, measurable AC-P1 criteria (none pre-claimed as passing), Phase 1 deliverables, an exit gate distinguishing Verified / Implemented-not-verified / Blocked-external / Deferred, and bounded experiments E-1…E-4. Validation results are reported with each phase's commit.

## 0.2 Phase 4 — event discovery, recurrence and registration (implemented)

Phase 4 adds the event domain on top of identity. It does not change the token
system, locale routing, component contracts or the Phase 3 auth behaviour.

**Data model.** Migration `db/migrations/0002_events.sql` adds five tables —
`events`, `event_series`, `event_occurrences`, `event_categories`,
`event_registrations` — with the constraints and partial unique indexes described
in ERD §4. `events.organizer_id` references `organizer_profiles.user_id`; there is
deliberately no `community_id` yet.

**Backend.** `server/services/events/` holds timezone conversion, recurrence
expansion, normalization/search, slugs, validation, read views, event CRUD,
discovery/calendar queries, registration/cancellation and ICS generation. Every
route listed in API-CONTRACTS §9.1 exists, including the organizer workspace and
the single admin review action. Notifications use the Phase 3 table and cover
`registration.confirmed`, `registration.new`, `registration.cancelled`,
`registration.attendee_cancelled`, `event.material_change` and
`occurrence.cancelled`.

**Frontend.** Homepage, `/discover`, `/calendar`, `/events/[slug]`,
`/organizer`, `/organizer/events/new`, `/organizer/events/[id]`,
`/me/registrations` and `/app` now read the API during SSR. They render loading,
empty and error states; dates use `Intl` in the event's IANA zone (Jalali for
`fa`, Gregorian for `en`); Persian copy is authored, not mapped. `/app` is no
longer a labelled shell preview.

**Tests and verification.** See AC-P4 for the criterion-by-criterion evidence.
Unit suites (100 tests) cover time/DST, recurrence bounds, search normalization,
slugs and ICS. Integration suites (62 tests across identity, migrations and
events) boot the real H3 pipeline against a throwaway PostgreSQL:
discovery/filter/search, organizer review, per-occurrence concurrency, capacity,
cancellation, privacy, notifications, series regeneration, ICS and the public
organizer page.

**Decision register.** D-10's recommended policy is now the implemented policy (join link only to confirmed registrants, registration closes at start, attendee cancellation until start). A-1 (free events) is reflected by having no price column and a policy label only. A-4 (event↔community link) remains **open and deferred to Phase 5**; no `community_id` column exists yet.

**Deliberate divergences recorded in docs.** Additive `timezone` in event
payloads; ICS is a public non-JSON endpoint; discovery/calendar cache headers are
public only for anonymous reads; the series regeneration pin rule is stricter
than ADR-0007's sketch; and the materialization horizon has no background refill.
`/fa` remains the default and `fa` UI is RTL.

## 0.3 Phase 5 — communities, social interactions, messaging and media (implemented)

Phase 5 adds the second product pillar. It does not change the token system,
locale routing, component contracts or the Phase 3/4 auth and registration paths.

**Data model.** Migration `0003_communities_social.sql` adds `communities`,
`community_categories`, `community_memberships`, `community_posts`, `comments`,
`reactions`, `user_blocks`, `direct_conversations`, `direct_messages`,
`content_reports` and `media_assets`, and adds `events.community_id` with
`ON DELETE SET NULL`. ERD §5 is the as-built reference, including the polymorphic
`content_reports` divergence.

**Backend.** `server/services/communities/` (validation, community lifecycle,
membership/manager rules, posts/comments/reactions), `server/services/social/`
(blocks, reports), `server/services/messaging/` (shared-context DMs) and
`server/services/media/` (storage port with MinIO + memory adapters, magic-byte
sniffing, signed URLs, visibility proxy). Every route in API-CONTRACTS §10 exists.
Permissions are resolved from current membership rows, never from client input;
manager status confers no event rights.

**Frontend.** `/communities` (filters and sort synced to the URL),
`/communities/[slug]` (join/leave, posts, comments, reactions, report, block, DM,
moderation), `/communities/new`, `/communities/[slug]/manage` (edit, cover upload,
member decisions, manager appointment/transfer, archive) and `/messages` are
API-driven with loading/empty/error states. The organizer event page gained the
community-link section. `app/data/events.ts` sample communities are no longer used;
the dev seed now creates a real community and a linked event.

**Tests and verification.** See AC-P5 for criterion-by-criterion evidence.
104 unit tests (15 files) pin time/DST, recurrence, search, slugs, ICS, config,
crypto and media magic-byte/signature behaviour. 76 integration tests (9 files)
boot the real H3 pipeline against PostgreSQL 18.6: community lifecycle and review,
membership/manager rules, post/comment/reaction scopes, archival keeping events
and registrations, shared-context DMs, symmetric blocking, report visibility and
dedupe, admin resolution, and private media. `pnpm check` is green (lint,
typecheck, unit, tokens 17/17, config, secret scan, build), `pnpm ui:check` is
**96/96** across both locales, and the built `.output` was driven through OTP →
community → post → DM → block → report on the dev database.

**Deliberate limits recorded in docs.** No live MinIO test, no public cover
derivatives, no admin queue UI, no attachments, no orphan sweep, and no unarchive
endpoint. A block hides interactions without revealing itself; admins still have
no DM read endpoint. These are stated in ERD §5, DOMAIN-MODEL §14,
API-CONTRACTS §10 and ADR-0011.


## 0.4 Phase 6 — notifications, Web Push and PWA (implemented)

Phase 6 turns the Phase 4/5 `notify()` calls into a user-facing notification
system and adds the installable app shell. It does not change authentication,
event/community permissions, the token system or locale routing.

**Data model.** Migration `0004_notifications_pwa.sql` adds
`notification_preferences`, `push_subscriptions` and `push_deliveries` (ERD §6).
The `notifications` row and its privacy invariants are unchanged. `system_settings`
is deliberately not added: VAPID presence is the push feature flag.

**Backend.** `server/services/notifications.ts` now writes the push outbox in the
same transaction as the notification and returns unread counts/preferences.
`server/services/push/` holds the `PushProvider` port, a `web-push` adapter, content
localization, subscription lifecycle and a `FOR UPDATE SKIP LOCKED` dispatcher.
`server/plugins/push-dispatch.ts` runs the worker in-process when VAPID is
configured. Six routes cover push config, subscriptions, unread count and
preferences (API-CONTRACTS §11). API errors stay honest: disabled push answers
`503 push_not_configured`; provider failures are recorded in the outbox and never
fail the triggering mutation; only a provider 2xx marks a delivery `sent`.

**Frontend.** `/notifications` is the private notification centre with unread
badge, filters, mark-one/mark-all and a preferences panel. `/app/preferences` gains
per-type push switches, browser subscription control and an install prompt.
`LayoutOfflineBanner` reports loss of connectivity. The app shell now has a
notification destination and a header bell. `UiAppIcon` gained `bell`.

**PWA.** `/manifest.webmanifest` is brand-config driven; `scripts/pwa-icons.mjs`
generates 192/512/any, 512 maskable and 180 Apple icons from the single source.
`public/sw.js` is served no-store, never touches `/api/` or non-GET requests, caches
HTML only for an explicit public allowlist, and falls back to a bilingual
`/offline.html`. Subscription rotation is re-saved while permission remains
granted.

**Tests and verification.** See AC-P6 for criterion-by-criterion evidence.
**116 unit tests / 17 files**, **84 integration tests / 10 files** (the new
`notifications-push.test.ts` covers generation, preferences, read state,
subscription ownership, provider-confirmed send, retry/backoff, 410 revocation,
mute-at-queue and mute-at-dispatch), and `pnpm ui:check` **106/106** including
manifest/icon/SW/offline assertions. `pnpm check` is green and `.output` builds.
No Docker/CI/browser run, as in earlier phases.

**Deliberate limits recorded in docs.** No reminder push (calendar `VALARM` owns
reminders), no e-mail/digest notifications, no per-device labels or admin push tool,
and no authenticated per-user ICS feed (D-14 chose the public event feed). Push
delivery is at-least-once; a crash between provider acceptance and the database mark
can duplicate a notification, which the same `tag` replaces visibly.


## 0.5 Phase 7 — organizer workspace and administration (implemented)

Phase 7 adds the two operator surfaces without changing auth, locale routing, the
event/registration core or the Phase 6 push outbox.

**Data model.** Migration `0005_organizer_admin.sql` extends
`organizer_profiles` with verification request/review columns and capability
suspension fields, and adds `system_settings` for the two documented boolean
review switches. There is no secret column and no payment/refund table.

**Organizer workspace.** `/organizer` now shows live counts and links to
`/organizer/profile` and `/organizer/communities`; the event page adds a
privacy-filtered registration overview. Owners can edit display name/bio, request
verification, and manage only communities where they hold an active manager
membership. Publication is review-aware: new-trust or review-flagged submissions
wait in `pending_review`; established organizers publish directly under the default
policy. Organizers still cannot mutate registrations or see phones/user ids.

**Admin workspace.** `/admin` is a Persian-first, RTL-aware shell over real data:
overview counts, user search and suspension/restoration, organizer verification,
trust and capability suspension, event review/unpublish/cancel, community
review/suspend/restore, report queue with safe target previews, the append-only
audit feed, and taxonomy/settings. Every route calls `requireAdmin` server-side;
the UI turns a failed fetch into `404`. Admin actions are audited exactly once.

**Suspension semantics.** Account suspension revokes sessions, cancels future
confirmed registrations, decrements occurrence counters and sends a count-only
notice to organizers; restoration does not recreate cancelled registrations.
Organizer-capability suspension blocks workspace writes but leaves published events
live. Self-suspension and suspension of another platform admin are refused.

**Audit safety.** The audit writer rejects secret-shaped and free-text metadata at
runtime. Human explanations live on the affected row, never in the audit feed;
IP hashes are not returned. New actions are listed in API-CONTRACTS §12.3.

**Tests and verification.** See AC-P7 for criterion-by-criterion evidence.
`organizer-admin.test.ts` adds **14 integration tests** covering authorization,
verification, review, suspension/restoration, registration privacy, reports,
community suspension, settings, taxonomy and audit redaction. A unit suite covers
the audit deny-list and the settings registry. **126 unit tests / 18 files** and
**98 integration tests / 11 files** pass; `pnpm ui:check` **130/130** covers the new organizer pages and proves all eight admin routes answer `404` anonymously.
No payments, refunds or settlements exist.

**Deliberate limits.** No bulk attendee export, no admin editing of event content,
no DM read path, no second-approver workflow, no automated occurrence top-up, and
no browser-level modal click-through in this environment. These are recorded, not
waived.


## 0.6 Phase 8 — security, quality and MVP acceptance (audit complete)

Phase 8 did not add product features. It audited every area required by the phase
brief and fixed the confirmed critical/high issues it found. The full finding
ledger and release blockers are in
[`docs/security/THREAT-MODEL.md`](security/THREAT-MODEL.md#phase-8-verification-note-security-quality-and-mvp-acceptance).

**What changed**

- **Auth.** OTP request no longer reveals account existence/status or
  `isNewAccount`; status is disclosed only after code verification. Password
  login has separate per-phone/per-IP limits and a timing-equalising dummy hash.
  `x-forwarded-for` is ignored unless `TRUST_PROXY_HEADERS=true`.
- **Sessions.** Sliding idle now actually extends on use; admin sessions are
  refused after 12 idle hours.
- **CSRF/CORS.** Cross-site mutating API requests are refused by Origin and
  `Sec-Fetch-Site`; no CORS grant is emitted.
- **Headers.** CSP (`script-src 'self'` + per-response nonce), nosniff, referrer,
  permissions, COOP/CORP; HSTS/XFO only in production.
- **Deletion.** Cancels future registrations (releasing seats and notifying
  organizers), revokes push subscriptions, removes the organizer's public
  identity immediately; `pnpm accounts:maintain` anonymizes after 30 days.
- **Uploads/network.** Soft-deleted events can no longer receive covers; push
  endpoints are restricted to known browser push providers (SSRF).
- **SEO.** `/robots.txt` and `/sitemap.xml` list only public/published content;
  private pages stay `noindex`.
- **Abuse.** Community posts/comments/reactions are rate-limited.

**Verification actually executed on this host (2026-10-14)**

| Gate | Result |
|---|---|
| `pnpm lint` | pass |
| `pnpm format:check` | pass |
| `npx nuxt typecheck` (strict) | pass |
| `pnpm test:unit` | **156 pass / 22 files** |
| `pnpm test:integration` | **108 pass / 11 files** |
| `pnpm check` (lint, typecheck, unit, tokens, config, secret scan, build) | pass |
| `pnpm ui:check` against the production build | **137/137 pass** |
| `pnpm scan:secrets` / `pnpm scan:artifacts` | clean |
| `pnpm config:check` | 13 cases pass |
| `node scripts/compose-check.mjs` | 27/27 pass |
| `pnpm image:check` (`--static-only`) | pass; runtime checks skipped (no Docker daemon) |
| Production build | pass; client 1.21 MB, 491.12 kB gzip |
| `pnpm audit --prod` | **6 advisories (1 high, 5 moderate) — release blocker** |
| Local warm SSR TTFB (seeded dev DB) | 20–90 ms (home/discover/event/sitemap) |
| Docker image build, live MinIO policy, headless axe/Lighthouse, real SMS/push | **not run** (no daemon/registry/browser/provider credentials) |

**Known limits, not waived**

- The one High dependency advisory (`decode-uri-component` via
  `minio@8.0.7 > query-string@7.1.3`) has no compatible upstream fix; see the
  threat model for the reachability argument and the release-blocker decision.
  The base Node image is an exact tag, not a digest, in the local Dockerfile.
- AC-PLAT 20 (LCP/INP/CLS) and 21 (WCAG 2.2 AA / keyboard-only J1–J4) are
  **blocked**, not passed: there is no browser or lab harness here. `ui-check`
  is static HTML evidence only.
- The 30-day anonymization is a scheduler job (`pnpm accounts:maintain`); this
  repository does not run a scheduler. A deployment without one leaves accounts
  in `deletion_pending`.
- Community posts/comments, DMs and media rows are retained under the
  pseudonymous user id after anonymization; retention policy needs legal review
  (D-06). No legal/privacy-compliance claim is made.
- No live MinIO bucket-policy test, no image-layer secret scan, no real Kavenegar
  delivery and no real push service call.


## 0.7 Phase 9 — production deployment and release readiness (implemented, not deployed)

Phase 9 did not add product features. It turned the deployment design into
reviewable artifacts and executed every check that did not require a container
daemon, registry, public DNS or MinIO.

**As built**

- **Edge:** `deploy/nginx/dorehami.conf.template` (Nginx 1.28.0 pinned) terminates
  TLS 1.2/1.3, redirects HTTP, serves the ACME webroot, rejects unknown hosts,
  overwrites `X-Forwarded-For` with `$remote_addr`, caps uploads at 6 MiB, keeps
  CSP owned by the app and logs JSON without query strings. `compose.prod.yaml`
  publishes only 80/443; the proxy is read-only with only `NET_BIND_SERVICE`.
- **Topology:** app image pinned by digest, one-shot migrate with the same image,
  app read-only/non-root, waits for PostgreSQL **and** MinIO health, proxy waits
  for app readiness, MinIO console off, resource and log limits on every
  long-running service.
- **Release identity:** `scripts/release-manifest.mjs` binds image digest, git
  commit, latest migration and dirty state; `scripts/image-verify.mjs` verifies the
  OCI digests, non-root user, no dev tooling/credentials, and executes the image's
  own CMD against a real PostgreSQL.
- **Backup/restore:** `scripts/db-backup.sh` (custom dump, read-back check,
  SHA-256, optional age, retention) and `scripts/db-restore.sh` (byte checksum,
  explicit confirmation, single transaction). `pnpm backup:drill` reproduces the
  whole cycle.
- **Operations:** production runbook, release checklist, backup/restore,
  disaster recovery, troubleshooting and monitoring/logging documents; HTTPS,
  firewall and secret-handling procedures.

**Verification actually executed (2026-10-14)**

| Gate | Result |
|---|---|
| `pnpm test:unit` | **156 / 156**, 22 files |
| `pnpm test:integration` | **108 / 108**, 11 files |
| `pnpm build` | pass; client 1.21 MB / 491.12 kB gzip |
| `pnpm image:build` + `image:verify` | **15/15**; image CMD served `/api/health` and `/api/ready` against PG 18.6 |
| Reproducible image | two builds → same `sha256:3ebc0de4…` digest |
| `pnpm deploy:drill` | **16/16**; v1→v2→rollback to v1 digest, non-root, migrations unchanged |
| `pnpm backup:drill` | **8/8**; actual dump/restore, marker + 33 tables + 6 migrations; tampered dump rejected |
| `pnpm smoke:check` (production-mode build + PG 18.6) | **18/18** |
| `pnpm proxy:check` | **27/27** |
| `compose-check --schema` | **42/42** (Compose Specification schema) |
| `scan:secrets` / `scan:artifacts` | clean |
| `image:check --static-only` | pass |
| `pnpm audit --prod` | **6 advisories (1 high, 5 moderate) — release blocker** |

**Not verified / blocked**

- Fresh Compose deployment, `docker compose config/up`, registry pull, kernel
  namespace container start and named-volume persistence across container
  recreation: no Docker daemon.
- Live TLS handshake, Nginx `nginx -t`, HTTP→HTTPS and certificate renewal: no
  nginx/daemon or public DNS.
- Live MinIO bucket existence/privacy and media backup/replication: no MinIO
  daemon.
- Real off-host backup destination, age key custody, restore into a production
  host, RPO/RTO measurement.
- Real Kavenegar delivery, real push delivery, browser/PWA/Lighthouse/axe.
- CI workflow execution: the session token still cannot commit under
  `.github/workflows/`; the workflow text is in `CI-WORKFLOW.md`.

**Release blockers (not waived):** the minio dependency advisory; no real
container/Compose/TLS/MinIO execution; no real provider delivery; no
browser-based accessibility/performance. The project is therefore **not claimed
production-ready**. `artifacts/release-manifest.json` and the local image digest
are verification artifacts from a dirty tree, not a release.
