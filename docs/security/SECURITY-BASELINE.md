# Security Baseline — Dorehami

Minimum requirements; implementation phases must not ship below this bar. Owner: whoever implements the phase; verified in Phase 8 hardening.

## 1. General

Server-side authorization on every protected operation (frontend hiding is never a control) · deny by default · least privilege for DB/MinIO/provider credentials · security headers (CSP, `X-Content-Type-Options`, `Referrer-Policy`, `frame-ancestors`) on all responses · HTTPS only in production with HSTS · dependencies pinned, audited in CI, updated monthly (Provisional cadence).

## 2. Authentication — OTP & password policy

- OTP: ≥6 digits from a CSPRNG; stored **hashed** (HMAC/hash with server secret), 5-minute expiry (Provisional), ≤5 verification attempts, single-use, one active challenge per phone+purpose, resend cooldown 60s, request rate limits per phone/IP (T-01/02/13).
- SMS text contains only the code + product name (from brand config), expiry notice, and "ignore if not requested" line. Codes never appear in logs, URLs, or analytics.
- Optional password: Argon2id (or bcrypt cost ≥12 — Phase 3 picks per library support) hashing; min length 10 (Provisional), breach-list check optional; password login rate-limited like OTP verify; changing password or phone re-authenticates with OTP and revokes other sessions.
- Production fail-safe: app **refuses to start** or refuses auth requests if the real SMS provider is unconfigured or the mock provider is selected in production (T-22). A failed SMS send surfaces as an honest error (`PROVIDER_UNAVAILABLE`), never success.

## 3. Sessions & cookies

Server-side sessions; token = ≥256-bit random, stored hashed; cookie `HttpOnly; Secure; SameSite=Lax` (evaluate Strict in Phase 3), path-scoped; rotation on login and capability/role change; idle timeout Provisional 30 days sliding with 90-day absolute for users, shorter for admins (12h idle, Provisional); logout revokes server-side; settings page lists sessions with revoke (Provisional MVP inclusion — recommended).

## 4. Authorization, suspension & blocking

Account suspension (admin, audited): revokes all sessions, blocks login (`ACCOUNT_SUSPENDED`), cancels future registrations with organizer-visible count updates, and blocks event creation/management while the organizer capability is suspended — but never auto-cancels the organizer's events (DOMAIN-MODEL §10; an explicit audited admin choice does). Blocking (if founder approves D-05): enforced server-side at conversation-initiation and message-send, gives the blocked party no confirmation signal, and is covered by two-user tests like every other authorization rule.

## 5. Permissions

Capability/resource model per ADR-0006: platform admin (platform scope) · organizer capability (own resources) · community manager (that community) · member (membership-scoped) · participant (conversation/registration-scoped). Every handler re-checks against the loaded resource; two-user BOLA tests per endpoint are merge-blocking.

## 5. Input, output, files

Schema validation on all inputs; parameterized queries only; user content plain-text with escaping (no unsanitized HTML in MVP); URL fields scheme-whitelisted and never server-fetched (T-11); uploads: images only, content-sniffed, ≤5MB (Provisional — validate for event covers Phase 2), random object keys, private MinIO buckets, signed URLs ≤15 min for private media; SVG disallowed in MVP.

## 6. Rate limiting & abuse

Global + per-route limits (auth, OTP, search, upload, messaging, reports); `429` + `Retry-After`; limits configurable via env, documented in ENVIRONMENT-AND-SECRETS. CAPTCHA only as an escalation after thresholds, privacy-reviewed (D-14).

## 7. Secrets & configuration

Secrets only via environment/secret files outside Git; `.env.example` documents names with dummy values; CI secret scanning; startup validation fails fast listing missing required variables (names only); secrets never printed in logs or health endpoints; rotation procedure documented before first production deploy.

## 8. Logging, audit, privacy

Structured logs with redaction (no OTPs, tokens, passwords, message bodies, full phone numbers — mask to last 2 digits where operationally needed); AuditLog append-only at application level for: admin actions, capability grants/revocations, verification decisions, moderation actions, system-setting changes — capturing actor, action, target, timestamp, minimal metadata. Analytics: minimal, self-hosted or none in MVP; no third-party trackers on authenticated pages (Confirmed principle: privacy-conscious).

## 9. Production configuration checklist (gate for Phase 9)

Real SMS provider active & mock blocked · debug off · HTTPS + HSTS · MinIO/DB not publicly exposed · backups tested (restore drill) · secret scan clean · default/dummy credentials absent · error pages leak no stack traces · health endpoint exposes no config values.

## 10. Phase 3 as-built record — identity slice

Normative requirements above are unchanged. This section records what the
implementation does today, including the one deliberate deviation, so the Phase 9
hardening pass starts from facts instead of assumptions.

| Baseline requirement | As built (Phase 3) | Evidence |
|---|---|---|
| §1 security headers on all responses | `/api/*` responses carry `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, plus a server-generated `X-Request-Id`. **CSP and HSTS are not implemented**: CSP needs the page asset inventory and HSTS belongs at the TLS termination point. Both stay open for the Phase 9 gate. | `server/plugins/request-context.ts`; headers asserted by the auth suites |
| §2 OTP: hashed, ≤5 attempts, single use, 60s cooldown, per-phone/IP limits | Code stored as `HMAC-SHA256(secret:otp, salt:code)`; 5-minute TTL; attempt counter and consumption committed **before** the rejection is thrown, so the lockout cannot be rolled back; invalid/replayed attempts also spend the per-phone verify budget; requests limited per phone and per IP. | `server/services/auth/otp.ts`, `rate-limit.ts`; `auth-otp.test.ts` (13 tests) |
| §2 password: Argon2id or bcrypt ≥12 | **Deviation, recorded:** scrypt with N=2^15, r=8, p=1, 64-byte output, per-password salt, stored self-describing (`scrypt$N$r$p$salt$hash`). `node:crypto` ships scrypt; no Argon2 binding is in the dependency set, and adding a native dependency was judged a larger risk than an above-OWASP-minimum scrypt. Revisit with ADR-0005 if Argon2id becomes available without native build friction. | `server/utils/crypto.ts`; `auth-crypto.test.ts` |
| §2 production fail-safe | Boot rejects `SMS_PROVIDER=mock` and a missing `SESSION_SECRET`/`KAVENEGAR_API_KEY`; a requested real provider without a key answers `503` rather than silently using the mock; a provider send failure is `502 PROVIDER_UNAVAILABLE` and creates no challenge. | `server/utils/config.ts`, `http.ts`; `config.test.ts`, `sms.test.ts`, `auth-otp.test.ts` |
| §3 sessions: ≥256-bit token, stored hashed, rotation, idle + absolute, revoke on logout | 32-byte CSPRNG token, stored as HMAC-SHA256(secret:session, token); a new row on every login (no reuse); idle 30 d sliding / absolute 90 d; logout, logout-all, password change, suspension and deletion revoke rows, not just cookies. Replayed tokens fail the `revoked_at is null` predicate. | `server/services/auth/sessions.ts`; `auth-otp.test.ts`, `auth-profile.test.ts` |
| §3 cookie policy | `dorehami_session`: `HttpOnly`, `Secure` in production, `SameSite=Lax`, `Path=/`. Lax was evaluated and chosen: the OTP flow arrives from an SMS link, where `Strict` would drop the session cookie on the first navigation. The deletion marker is narrower (`SameSite=Strict`, 10-minute HMAC bound to one user id) because it authorises one irreversible action. | `sessions.ts`, `deletion-marker.ts`; cookie attributes asserted in `auth-profile.test.ts` |
| §3 session list with revoke | `GET /me/sessions` returns own live sessions (id, current flag, user agent, timestamps) with **no token and no IP**; `DELETE /me/sessions/:id` matches `(id, user_id)` and answers `404` for anyone else's id. | `sessions.ts`, `auth-profile.test.ts` |
| §4 suspension semantics | Suspension revokes every session in the same transaction as the status change; login and OTP verification refuse a suspended account; public profiles of suspended accounts answer `404`. | `profile.ts`; `auth-otp.test.ts`, `auth-profile.test.ts` |
| §5 authorization, BOLA | No route accepts a user id; every `/me` route derives it from the session. Cross-user tests cover profile edit payloads (unknown-field `400`), profile reads (visibility → `404`), session listing and cross-account session revocation. | `auth-profile.test.ts` |
| §8 logging / audit | Structured logs carry event names and non-sensitive identifiers only — never codes, tokens, passwords, provider secrets or full phone numbers; provider failures log a provider code, not the response body. Audit rows exist for login, logout, logout-all, password set/change, session revoke, onboarding and deletion request, with actor, action, target and minimal metadata. | `otp.ts`, `kavenegar.ts`, `server/services/audit.ts`; audit assertions in `auth-profile.test.ts` |

## Phase 5 additions — community, messaging and media controls

- **Membership-derived authorization.** Manager/member rights come from the
  current `community_memberships` row on every request. A manager has no event
  rights; only the event organizer can set `events.community_id`.
- **Privacy-first negatives.** Non-participants get `404` (not `403`) for
  conversations, posts and media they must not confirm. A block produces a generic
  `403 interaction_blocked`; it is never disclosed to the blocked party.
- **Uploads.** Multipart only, 5 MB default, magic-byte allow-list (JPEG/PNG/WebP),
  SVG/HTML rejected, server-generated object keys, private bucket, signed URL TTL
  ≤900 s, byte proxy re-checks visibility, upload rate limit 20/hour.
- **Abuse.** DM initiation requires shared context; sends are limited to 60/min;
  reports to 10/day and deduplicated. Report details and DM bodies never enter
  notifications or audit metadata.
- **Configuration.** Production requires `MEDIA_DRIVER=minio` plus endpoint and
  credentials; the memory adapter is rejected at boot (`config.test.ts`,
  `scripts/config-check.ts`).

## Phase 6 additions — notifications, push and service worker

- **Secrets.** `VAPID_PRIVATE_KEY` is server-only and never returned or logged;
  `VAPID_PUBLIC_KEY` is public by design. Push endpoints are capabilities: the API
  returns endpoints without `p256dh`/`auth`, and an endpoint is bound to one account.
- **Content.** Notification payloads/push copies contain ids, enums, timestamps,
  event title and changed values already visible to the recipient. Message bodies,
  attendee identities, phones and join URLs are excluded; `push-content.test.ts`
  plants private content and asserts it is not echoed.
- **Links.** Internal paths only; `safeLinkPath` and the service worker both reject
  absolute/scheme-relative/backslash/control-character URLs and default to `/`.
- **Cache privacy.** `/sw.js` never handles `/api/` or non-GET, caches HTML only for
  an explicit public allowlist, and is served no-store. The Cache API is treated as
  shared across logout. Private page HTML (app, notifications, messages, me,
  organizer, admin, community manage) is served `private, no-store` with
  `x-robots-tag: noindex` by `server/middleware/private-pages.ts`.
- **Delivery honesty.** `sent` requires a provider 2xx; failures/retries are stored
  as short codes. Push is optional (VAPID), and a half VAPID configuration fails
  validation rather than silently falling back.
- **Residual:** browser-level cache/service-worker behaviour after logout needs a
  Phase 8 device audit (no browser in this environment).

## Phase 7 additions — organizer workspace and administration

- **Server-side authorization first.** Every `/api/v1/admin/*` handler calls
  `requireAdmin` before reading a body or target row. Every organizer route calls
  `requireOrganizer` and then checks ownership/capability against the loaded
  resource. The admin UI is not an authorization boundary: its pages call the API
  and turn a failed SSR fetch into `404`.
- **No global bypass.** Platform admin is a platform-scope capability (ADR-0006),
  not a switch that silently grants community-manager or event-owner rights.
  Admins may review/unpublish/cancel/suspend; they cannot edit event content,
  register on behalf, read DM bodies, or bulk-export attendees.
- **Suspension.** Account suspension revokes every session, refuses login, cancels
  future confirmed registrations in the same transaction, decrements occurrence
  counts and sends a count-only notice to organizers. Organizer capability
  suspension is separate and never auto-cancels events. Self-suspension and
  suspending another platform admin are refused (`400`/`409`).
- **Sensitive actions.** Suspension, restoration, verification decisions, trust
  changes, event unpublish/cancel, community suspension, taxonomies and settings
  require an explicit confirmation where destructive. Each successful mutation
  writes exactly one audit row.
- **Audit minimisation.** `audit_logs.metadata` accepts only ids, enums, counts,
  booleans and setting keys. The writer rejects secret-shaped keys
  (`password`, `token`, `authorization`, `cookie`, OTP/phone-shaped keys) and
  free-text keys (`reason`, `note`, `details`, `body`, `summary`) at runtime.
  Human explanations stay on the affected row; IP hashes are not returned by
  `/admin/audit-logs`.
- **Settings.** `system_settings` contains only the two documented boolean review
  switches. Secrets remain environment variables; the registry rejects unknown
  keys and wrong types, and every change is audited by key and values.
- **Privacy in the registration overview.** Owners see display names only when
  each attendee permits it; `hidden` attendees become a count. No phone, user id,
  DM body or export exists on the route.
- **Taxonomy.** Categories and cities are deactivated, never deleted.

## Phase 8 as-built — hardening and verified limits

- **Headers on every response.** `server/utils/security-headers.ts` emits CSP,
  `x-content-type-options: nosniff`, `referrer-policy`, `permissions-policy`,
  COOP and CORP. Production adds HSTS (`max-age=31536000; includeSubDomains`) and
  `x-frame-options: DENY`; non-production omits XFO so the development preview
  can be framed by its trusted parent, with CSP `frame-ancestors` still enforced.
  CSP has no `unsafe-inline` or `unsafe-eval` for scripts. Nuxt's inline
  bootstrap/import-map scripts receive a per-response nonce from the Nitro
  `render:html` hook; styles allow inline because Nuxt UI emits scoped style
  blocks.
- **CSRF/CORS.** `server/middleware/api-origin.ts` rejects mutating `/api/`
  requests whose `Origin` is not the request origin/`APP_BASE_URL`, whose
  `Sec-Fetch-Site` is `cross-site`, or whose `Origin` is `null`. No
  `Access-Control-Allow-Origin` is emitted, so a cross-origin read is blocked by
  the browser as well. Non-browser clients without either header are unaffected.
- **Proxy identity.** `x-forwarded-for` is honoured only with
  `TRUST_PROXY_HEADERS=true` (production Compose sets it; local/direct stays
  false). The header is still hashed before storage.
- **Sessions.** `currentAuth` extends the idle deadline and `lastSeenAt` on use
  (at most one write per hour). Admin sessions are refused after 12 idle hours
  even though the row's configured deadline is longer.
- **OTP non-enumeration.** Request always returns `202 { phone, expiresAt,
  resendAfter }`; no `isNewAccount`, no account-status code, and an SMS is
  attempted for suspended/deletion-pending numbers too. `verify` discloses the
  status only after the code is proved.
- **Password login.** Separate per-phone and per-IP limits; unknown phone,
  no-password account and suspended account all pay a scrypt verification
  against a fixed dummy hash before returning the same `401 PASSWORD_INVALID`.
- **Account deletion side effects.** In one transaction: status →
  `deletion_pending`, sessions revoked, future confirmed registrations cancelled
  (`cancelled_by_event`, counter decremented, organizer notified count-only),
  push subscriptions revoked, organizer profile name/bio/slug removed and page
  suspended. `pnpm accounts:maintain` anonymizes after 30 days and sweeps old
  sessions/rate-limit rows; it is a scheduler job, not an in-request promise.
- **Push SSRF.** Endpoints must be `https:` and on the browser push provider
  allow-list, enforced on save and again at dispatch. A legacy/forged row is
  exhausted without a network request.
- **Crawler boundary.** `/robots.txt` disallows authenticated workspaces;
  `/sitemap.xml` selects published future events/communities and active
  organizers. Private pages also carry `x-robots-tag: noindex, nofollow`, and the
  error page is `noindex`.
- **Artifact scanning.** `pnpm scan:artifacts` applies the credential-shape rules
  to the built `.output/` tree (source scan still skips build output by design).
- **Upload limit.** JSON mutations over 1 MiB are rejected before parsing; media
  uses the configured 5 MiB image limit plus multipart overhead.
- **Community abuse.** Post/comment/reaction creation is rate-limited per user
  (20/h, 60/h, 120/h).

### Verification on this host (2026-10-14)

| Gate | Result |
|---|---|
| ESLint + Prettier + strict typecheck | pass |
| Unit tests | 156 pass (22 files) |
| Integration tests | 108 pass (11 files) |
| `ui-check` (server-rendered, no browser) | 137/137 pass |
| `scan:secrets` + `scan:artifacts` | clean |
| `config:check`, `compose-check`, `image:check --static-only` | pass / 27 compose checks |
| production build | pass (client 1.21 MB, 491 kB gzip) |
| `pnpm audit --prod` | **6 advisories (1 high, 5 moderate)** — release blocker |
| Docker image build / live MinIO / headless a11y / Lighthouse | **not run** (no daemon, registry or browser) |

No accessibility conformance level is claimed. Static checks cover landmarks,
headings, skip links, alt text, language/direction, placeholders and focusable
controls, not a rendered WCAG 2.2 AA audit. No Core Web Vitals field data exists;
local warm SSR TTFB was 20–90 ms on the seeded development database.
