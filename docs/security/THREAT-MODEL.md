# Threat Model — Dorehami

Method: asset/actor/path analysis per feature area; severity = likelihood × impact (Critical/High/Medium/Low). Every threat has a testable control — the "Verification test" column feeds [ACCEPTANCE-CRITERIA](../quality/ACCEPTANCE-CRITERIA.md) and phase test plans. Actors: anonymous internet user (A), authenticated user (U), malicious organizer/member (M), external attacker with stolen credentials (X), abusive automated client (Bot).

| # | Threat (asset / actor) | Path | L×I = Sev | Preventive controls | Detective controls | Verification test | Priority |
|---|---|---|---|---|---|---|---|
| T-01 | Account takeover via OTP abuse/brute force (accounts / A,Bot) | Guess OTP, credential-stuff password login, abuse recovery | M×H = **High** | 6-digit+ OTP, 5-min expiry, ≤5 attempts, per-phone/IP rate limits, resend cooldown, optional-password policy §Baseline-2, login alerts (Provisional) | Auth failure metrics, anomaly alerts on OTP request spikes | Automated brute-force test hits lockout; expired/replayed codes rejected | P1 (Phase 3) |
| T-02 | OTP replay/reuse/bypass (sessions / A) | Reuse consumed code, race verify, skip verify via direct API call | M×H = **High** | Single-use challenges consumed transactionally; hashed codes; purpose binding; session only issued inside verify transaction | Audit of verify anomalies | Replay test: second verify of same code fails; concurrent verify yields ≤1 session | P1 |
| T-03 | Session fixation/theft, incomplete logout (sessions / X) | Fixated cookie, XSS token theft, logout only clearing cookie | M×H = **High** | Server-side sessions, opaque HttpOnly Secure SameSite cookies, rotation on login/privilege change, logout revokes server-side, session list + revoke-all in settings (Provisional) | `last_seen` metadata; user-visible session list | Logout then replay old token → 401; login rotates token | P1 |
| T-04 | BOLA/IDOR (all resources / U,M) | Change IDs on registrations, posts, messages, admin routes | H×H = **Critical** | Server-side per-resource authorization on every handler (API-CONTRACTS §5); opaque IDs; deny-by-default | Authorization-failure logging | Per-endpoint two-user test suite: every cross-user access → 403/404 | P1, every phase |
| T-05 | Privilege escalation to organizer/admin (platform / U) | Forge role fields, mass-assignment, direct admin route calls | M×C = **Critical** | Capabilities changed only by dedicated server flows; strict input schemas (no role fields accepted); admin grant via CLI + audit; admin routes check platform role server-side | AuditLog on every capability change; alert on admin grants | Attempt role injection in profile/event payloads → ignored+logged, tests pass | P1 |
| T-06 | Attendee data exposure (PII / M,A) | Organizer or public page leaks attendee lists/phones | H×H = **Critical** | Attendee visibility setting enforced in queries; organizers see display names only (never phone numbers); public pages show counts only | Access logs sampled; privacy test fixtures | Tests: anonymous/participant/organizer each receive exactly allowed fields | P1 (Phase 4) |
| T-07 | Profile/DM exposure (privacy / A,U) | Guess conversation IDs, scrape profiles | M×H = **High** | Participant check on every message read/write; profile visibility enforced server-side; no DM content in notifications beyond policy | 403 pattern logging | Non-participant conversation access test → 403; hidden profile test | P1 (Phase 5) |
| T-08 | SQL injection / malicious input (DB / A,U) | Crafted filters, search `q`, sort params | M×H = **High** | Drizzle parameterized queries only; sort/filter whitelists; schema validation at boundary; no raw SQL string building | DB error alerting (sanitized) | Injection payload corpus in API tests; code-review rule: no string-concatenated SQL | P1 |
| T-09 | XSS (content / M) | Script in posts, descriptions, links, display names rendered to others | H×H = **Critical** | Vue auto-escaping; never `v-html` on user content (rich text, if ever, via sanitized renderer — MVP plain text, Provisional); URL scheme whitelist (`https:` only); CSP headers | CSP report endpoint (Phase 8) | Stored-XSS payload tests on every user-content field; CSP present in headers test | P1 |
| T-10 | CSRF / CORS / cookie misuse (sessions / A) | Cross-site POSTs with victim cookie | M×H = **High** | SameSite=Lax (Strict where flows allow), CSRF token or strict Origin/Referer check on mutations (Nitro config Phase 1), CORS allowlist = own origins only | Origin-mismatch logging | Cross-origin mutation test → 403; CORS preflight test | P1 (Phase 1) |
| T-11 | SSRF (server / U,M) | Event online-URL/image-from-URL fetched server-side, metadata endpoint probing | M×M = **Medium** | Event links and images are never fetched. The one outbound user-influenced target is a Web Push endpoint: it must be `https:` and belong to a known browser push provider (FCM, Mozilla, Apple, WNS), checked both when stored and again at dispatch (Phase 8, T-25). | Egress logging if a fetcher is ever added | `push-endpoint.test.ts` allow/deny matrix; code/architecture check for `fetch` of user URLs | P2 |
| T-12 | Malicious uploads / MinIO exposure (media, infra / U,Bot) | MIME spoofing, oversized/polyglot files, public bucket listing | H×H = **Critical** | Size caps, content-sniffed type whitelist (images only in MVP), server-generated object keys, private buckets, short-lived signed URLs, AV scan (Provisional Phase 8 if available), no SVG uploads (or sanitized) | Upload rejection metrics; bucket-policy check in deploy runbook | Upload spoofed/oversized/SVG tests rejected; anonymous bucket listing denied; signed URL expiry test | P1 (Phase 4/2 media) |
| T-13 | SMS abuse / provider cost (budget / Bot,A) | OTP request flooding many numbers | H×M = **High** | Per-phone/IP/device rate limits + cooldowns, CAPTCHA after threshold (Provisional, privacy-reviewed), daily budget alert | Provider spend/request dashboards, alerts | Load test: flood capped, `429` + cooldown enforced | P1 (Phase 3) |
| T-14 | Spam, bot registrations, report abuse (integrity / Bot,M) | Mass signups, fake registrations filling capacity, false reports | H×M = **High** | Auth required to register; rate limits; publication review for low trust; report rate limits; admin tooling to bulk-remove | Registration-velocity metrics per event/organizer | Bot-simulation test hits limits; capacity cannot be filled by one account (1 reg/user) | P2 |
| T-15 | Capacity race conditions (integrity / U,Bot) | Parallel registrations for last seats | M×H = **High** | Transactional check+insert with row lock/atomic conditional update; partial unique index (ADR-0008) | `registered_count` reconciliation job/test | Concurrency test: 50 parallel requests for capacity 10 → exactly 10 confirmed | P1 (Phase 4) |
| T-16 | Recurring-event abuse (integrity/DoS / M) | Absurd rules (minutely × years) exhausting storage/queries | M×M = **Medium** | Rule validation: min interval, max occurrences (Provisional ≤ 366/series), materialization window 6 months, per-organizer series caps | Series-size metrics | Fuzz recurrence rules → invalid rejected, occurrence count bounded | P2 (Phase 4) |
| T-17 | Secrets/PII in logs (confidentiality / X,insider) | OTP codes, tokens, phone numbers logged | M×H = **High** | Structured logging with a redaction allowlist; never log bodies of auth/messaging endpoints; log `requestId`, IDs, not content | Log-scan CI check for patterns; manual review | Grep-based log test in CI; attempted OTP in payload absent from logs | P1 (Phase 1) |
| T-18 | Unauthorized admin actions/config change (platform / U,X) | Stolen admin session, missing audit, silent setting changes | L×C = **High** | Admin role server-enforced; sensitive actions confirm + audit (actor/action/target/minimal metadata); `system_settings` changes audited; admin session shorter idle timeout (Provisional) | Append-only AuditLog review; alerts on admin grants | Non-admin admin-route tests → 403; every admin mutation produces exactly one audit row | P1 (Phase 7) |
| T-19 | Secret exposure via Git/images/logs (infra / A,insider) | Committed `.env`, secrets in image layers or docs | M×C = **Critical** | `.gitignore` + secret scanning CI, env-only secrets, image-layer secret scanning (ADR-0018 E-1) reduces layer risk, docs contain variable *names* only | Pre-commit/CI secret scan; repo history scan before first deploy | Secret-scanner passes on repo; simulated leaked key in test branch is caught | P1 (Phase 1) |
| T-20 | DoS / expensive endpoints (availability / Bot) | Search/filter abuse, huge pages, image bombs | M×M = **Medium** | Pagination caps, query timeouts, rate limits on search/auth/upload, image variant generation bounded/async (Phase decision) | Latency/error dashboards | Load test on discovery endpoints within perf targets at agreed concurrency (Phase 8) | P2 |
| T-21 | Notification abuse / unsafe links (users / M) | Phishing links in notifications, notification spam | M×M = **Medium** | Notifications carry internal validated paths only (no user-supplied URLs rendered as links), per-type preferences, rate-limited triggers | Report flow covers notification abuse | Test: crafted payload cannot inject external link into notification rendering | P2 (Phase 6) |
| T-22 | Mock/dev functionality in production (integrity / A) | Mock SMS accepts `123456`, debug routes shipped | M×C = **Critical** | Provider selection by env with production fail-fast validation; mock adapter excluded/blocked when `NODE_ENV=production`; no debug routes in prod build; startup config validation refuses unsafe combos | Startup self-check logs provider mode (name only); deploy checklist item | Production-mode boot with mock/missing SMS config **fails**; fixed-code OTP rejected in prod-mode test | P1 (Phase 1/3) |

| T-23 | Blocked-user circumvention & suspension bypass (users, integrity / M, suspended U) | Blocked user creates a new conversation path or keeps sending in an old one; suspended organizer keeps acting through an already-issued session or stale capability cache | M×M = **Medium** | Block + suspension enforced server-side at initiation, send, and every privileged mutation (not just at login); suspension revokes sessions immediately; capability checks read authoritative state, never cached claims (DOMAIN-MODEL §10–12) | Denied-send/suspension-action logging | Tests: after block, initiation and sends fail generically; after suspension, existing session tokens and event-mutation calls are rejected | P2 (Phase 5/7; **if D-05 approved** — otherwise report-only subset applies) |
| T-25 | Push-endpoint SSRF (server/network / U) | Register `https://127.0.0.1/…`, a metadata service or an attacker host as a push subscription, then make the dispatcher POST to it | M×M = **Medium** | Provider-host allow-list on save **and** dispatch; `https:` only; `localhost`/private literals and suffix-confusion hosts rejected; per-user subscription limit | Dispatch marks a non-allow-listed legacy row `exhausted` without a network call | Unit allow/deny matrix and integration subscription tests | P1 (Phase 8) |
| T-24 | Production-image supply-chain tampering (infra / external attacker, compromised CI) | Floating base tags, unverified artifact substitution, or tampered CI output reaches the VPS | L×H = **High** | App image built by the ADR-0018 selected workflow (standard Dockerfile by founder-approved default; Dockerfile-less only if it passes the same E-1 criteria) from base images **pinned by digest**, no secrets in any image layer (scanned), image referenced by digest in production Compose, registry write access limited to CI, artifact digest recorded per release; fallback Option B requires checksum-verified tarballs | Registry/CI audit logs; deploy-time digest recorded in release notes | Phase 1 experiment E-1: altered digest/checksum is rejected; deploy refuses a floating tag; secret scan of image layers passes | P1 (Phase 1) |

## Residual risks & notes

- SMS delivery itself (SIM swap, interception) is an inherent OTP weakness: mitigated partially by optional password + session controls; passkeys/WebAuthn are post-MVP candidates (recorded, not promised).
- Privacy/legal retention periods (reports, audit, deleted content) need legal validation (D-06) before Phase 8 sign-off.
- Severity assumes an internet-facing production VPS; re-score after Phase 1 deployment design.

## Phase 1 implementation notes (2026-11-28)

Controls that now exist in code, mapped to the threats above — and honestly
marked where verification is still outstanding:

| Threat | Implemented control | Verified |
|---|---|---|
| T-08/T-16 log leakage | `server/utils/logger.ts` pino with explicit redaction paths (authorization, cookie, password, token, secret, otp, phone, databaseUrl/DATABASE_URL) | unit test asserts redaction |
| T-19 secret exposure | `pnpm scan:secrets` credential-shape scan over tracked + untracked files; `.env.example` dummy values; Dockerfile copies no `.env`; CI image layer scan | repository scan green; image scan pending (no daemon) |
| T-20 misconfiguration | `server/utils/config.ts` single validated boundary; production boot exits 1 naming the variable; `SMS_PROVIDER=mock` and `LOG_LEVEL=debug` rejected in production | verified by starting the production server without config |
| T-22 fabricated success in prod | Production-mode mock-provider rejection exists at the config layer, so no provider can silently fall back to a mock in production | verified at config level; the OTP path itself is Phase 3 |
| T-24 image/workflow | Non-root runtime, read-only rootfs and dropped capabilities in `compose.prod.yaml`, no secrets in layers, digest-pinned deployment (`@${APP_IMAGE_DIGEST}`) | static checks only; runtime assertions pending CI |
| T-23 supply chain | pnpm 12 frozen-lockfile verification, `minimumReleaseAge` policy, explicit `allowBuilds` allow-list (only `esbuild`, `vue-demi`) | verified during E-2 (an hours-old `eslint` release was correctly refused) |

**Not yet addressed (unchanged, scheduled):** authentication, authorization,
rate limiting, CSRF, session handling — all Phase 3+; nothing in Phase 1 exposes
a product surface.

## Phase 5 verification note

The community/social slice is covered by `communities.test.ts`,
`social-privacy.test.ts`, `media.test.ts` and `media-validation.test.ts` (75
integration tests total). T-04: every community/post/comment/reaction/member route
re-resolves membership and role server-side; foreign ids answer `404`. T-07: a
non-participant reading a conversation gets `404`, admins have no DM read route,
and notifications carry only the conversation id. T-12: SVG, spoofed MIME,
oversized and non-manager uploads are rejected; bytes are sniffed, keys are
server-generated, the bucket is private, signed URLs expire, and the content route
re-checks visibility. T-14: reports are rate-limited (10/day), deduplicated, and
accepted only for visible targets. **Gap, not waived:** no live MinIO bucket-policy
test (no Docker daemon) and no AV scan; both stay open for deployment.

## Phase 6 verification note

Notifications and the PWA shell are covered by `notifications-push.test.ts`,
`push-content.test.ts` and `pwa-assets.test.ts`. **T-21:** links are internal
validated paths (`safeLinkPath` rejects `//`, absolute URLs, backslashes and control
characters); the service worker independently re-validates the push URL and defaults
to `/`; push copy never interpolates user-supplied URLs. Message notifications carry
the conversation id only (existing test), and the new push content test plants a
message body/sender in the payload and proves it is not echoed. **T-07:** push
payloads contain the event title the recipient may already see, never attendee
identities, phone numbers or join URLs. **T-22:** VAPID is all-or-nothing; half a
configuration fails validation, and the production mock check still covers SMS.
**Cache privacy (new surface):** the Cache API survives sign-out, so `/sw.js`
explicitly never handles `/api/` or non-GET requests and caches HTML only for an
allowlist of public routes; app, notifications, organizer, messages and admin are
excluded. `ui:check` and `pwa-assets.test.ts` are the guard, not a code-review
promise. Subscriptions are capability URLs: the API lists endpoints but never
returns `p256dh`/`auth`, and an endpoint cannot be claimed by another account.

**Residual risk, not waived:** without a headless browser the service worker's
runtime behaviour and the browser's own HTTP cache after logout were not inspected.
A Phase 8 device pass must confirm (a) an installed app opened after logout shows the
sign-in state, (b) no private navigation is served from `dorehami-v1-public`, and
(c) Android Chrome install and iOS Add-to-Home-Screen behave as documented.

## Phase 7 verification note (T-18, T-23, T-04)

`organizer-admin.test.ts` is the guard for the new surface:

- **T-04 — BOLA/IDOR.** A second organizer gets `403` on another owner's
  registration overview and `/me/organizer/communities` is membership-filtered.
  Admin reads are `401` anonymous, `403` for a signed-in non-admin.
- **T-18 — unauthorized admin actions/config changes.** All nine new admin read
  routes and the representative mutation (user suspension) are exercised as a
  non-admin. The suspension attempt leaves zero audit rows. Self-suspension is
  `400`; suspending another platform admin is `409`. Settings only accept the
  two documented boolean keys; unknown keys/types are `400`.
- **T-23 — suspension bypass.** An existing session is rejected (`401`) after
  account suspension, future registrations become `cancelled_by_event`, and the
  occurrence counter decrements. Organizer capability suspension blocks workspace
  writes (`403 ORGANIZER_SUSPENDED`) while the already-published public event
  remains available; restoration re-enables writes.
- **Audit leakage.** Integration tests assert that suspension/verification/
  moderation/taxonomy/settings actions produce exactly one row and that the
  serialized admin feed contains no reason text, phone number, session value or
  secret-shaped key. Unit tests exercise the deny-list directly.
- **Residual.** The admin queues do not rate-limit reads beyond normal auth and
  pagination, and destructive actions rely on the browser confirmation UI plus
  server tests; there is no second-approver workflow. Both are Phase 8 policy
  decisions, not hidden guarantees. No browser-level click-through was possible in
  this environment.

## Phase 8 verification note (security, quality and MVP acceptance)

Audit date: 2026-10-14. This section records what changed, what was verified and
what remains a **release blocker**. Nothing below is waived.

### Fixed in Phase 8

| Finding | Area | Fix | Evidence |
|---|---|---|---|
| F1 — account enumeration | Auth | `POST /auth/otp/request` no longer returns `isNewAccount` or `403 ACCOUNT_SUSPENDED` / `ACCOUNT_DELETION_PENDING`. Every phone gets the same `202` shape and an SMS attempt; status is disclosed only by `verify` after the code proves control. The request audit row stores `targetId: null`, not an IP hash. | `auth-otp.test.ts`: known/unknown/suspended identical request shape; suspended refused at verify; audit row contains neither phone nor IP hash |
| F2 — soft-deleted event media | Authz | `uploadMedia` used `eq(events.deletedAt, events.deletedAt)` (always true); now `isNull`. | typecheck + code review; existing media authorization suite |
| F3 — inline JSON-LD | XSS | `serializeJsonLd` escapes `<`, `>`, `&`, U+2028/29 before `innerHTML`. | `safe-json.test.ts` |
| F4 — admin user lookup | Efficiency | `getAdminUser` runs one id query instead of listing page 1 then querying again. | `organizer-admin.test.ts` |
| F5 — stale shared context | Messaging | A conversation may be opened only from a `scheduled`, not-yet-started occurrence; cancelled/past occurrences no longer qualify. | `social-privacy.test.ts` |
| F7 — response hardening | Headers | CSP (`script-src 'self' 'nonce-…'`, `object-src 'none'`, `frame-ancestors`), nosniff, referrer policy, permissions policy, COOP/CORP; HSTS and `X-Frame-Options: DENY` in production only (dev previews stay frameable via CSP). | `security-headers.test.ts`, `ui-check` header checks |
| F8 — dependency advisories | Supply chain | No upstream fix exists for `decode-uri-component` (via `minio@8.0.7 > query-string@7.1.3`); `stream-json` and `minimatch` are also transitive. Documented rather than overridden (the ESM-only fixed decoder would break minio's CJS `require`). | `pnpm audit --prod` (see blocker below) |
| F10 — crawler surface | SEO | `/robots.txt` disallows every authenticated workspace; `/sitemap.xml` lists only published future events, published communities and active organizers; error pages are `noindex`; private pages keep `x-robots-tag`. | `ui-check` robots/sitemap checks |
| F12 — join link scheme | Events | `onlineUrl` must be `https:`; `http:` is rejected. | `events-organizer.test.ts` |
| New — CSRF/CORS | Sessions | Origin/`Sec-Fetch-Site` check on every mutating `/api/` request; no CORS grant is emitted. | `ui-check` cross-site POST → `403`; same-origin app unaffected |
| New — proxy spoofing | Rate limits | `x-forwarded-for` is ignored unless `TRUST_PROXY_HEADERS=true`; production Compose sets it explicitly. | `config.test.ts` |
| New — session idle | Sessions | `currentAuth` now calls `touchSession`, so the sliding deadline actually moves; admin sessions resolve only within a 12-hour last-touch window. | `auth-profile.test.ts`, `organizer-admin.test.ts` |
| New — deletion side effects | Privacy | Account deletion cancels future registrations (releasing seats and notifying organizers), revokes push subscriptions, and removes the organizer's public name/bio/slug immediately. `scripts/account-maintenance.ts` anonymizes after the published 30-day window. | `events-registration.test.ts`, `events-organizer.test.ts`, `notifications-push.test.ts` |
| New — push SSRF | Network | Provider allow-list on save and dispatch (T-25). | `push-endpoint.test.ts` |
| New — community abuse | Rate limits | Posts (20/h), comments (60/h) and reactions (120/h) are limited per user. | route-level control; integration suites |

### Verified strengths (selected)

OTP single-use + row lock + attempt budget; identical password-login failure;
capacity row lock + partial unique index under twelve concurrent requests;
attendee list `403 participants_only`; non-participant conversation `404`; blocks
symmetric and silent; audit reads omit `ipHash`; settings allow-list; push
takeover `409 endpoint_taken`; `joinUrl` only for organizer/confirmed viewer and
deliberately absent from the ICS feed; compose prod read-only, non-root,
`cap_drop: ALL`, digest-pinned app image with a separate migration job.

### Release blockers (not waived)

1. **Dependency advisory (High).** `pnpm audit --prod` reports 6 advisories
   (1 high, 5 moderate) in `decode-uri-component@0.2.2`, `stream-json@1.9.1` and
   `minimatch@10.2.6`, all pulled through `minio` or `nitropack > archiver`.
   `minio@8.0.7` is the latest release and still requires the vulnerable
   `query-string@7` / `stream-json` ranges; no patched compatible version exists.
   `decode-uri-component@0.5.1` is ESM-only and cannot be substituted under
   `query-string@7`'s CommonJS `require`. The high ReDoS path is not reached by
   this code (`minio` uses only `query-string.stringify`; no user input is
   parsed), but the advisory is not fixed and therefore blocks release until an
   upstream release, a reviewed patch, or a replacement client with a documented
   risk decision.
2. **Base-image digest (Medium).** `Dockerfile` defaults to an exact Node version
   tag, not a digest. A release build must pass a digest-pinned `NODE_IMAGE`; no
   registry/daemon is available here to obtain or test one.
3. **No live deployment proof.** No Docker daemon, registry, or headless browser
   on this host: the image was not built, MinIO bucket policy was not exercised,
   and a11y/performance were not measured in a real browser.

### Residual privacy items (not legal claims)

Account anonymization clears the profile, organizer identity and interests and
releases the phone, but community posts/comments, direct messages and uploaded
media rows are retained under the pseudonymous user id. Retention periods and
whether user content should be deleted or tombstoned require the legal/privacy
review (D-06) already recorded as open. No compliance claim is made.
