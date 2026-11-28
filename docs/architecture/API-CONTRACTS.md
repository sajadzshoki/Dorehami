# API Contracts — Dorehami

Conventions, plus the **as-built** contract for the endpoints that exist. Nitro
server routes live under `/api/v1/…` (SSR pages call the same application services,
not HTTP self-calls). Phase 3 implements the identity slice — §8 is its contract and
is the only part of this document that describes running code; every other section
constrains later phases and is marked as such.

## 1. General conventions

- JSON over HTTPS; UTF-8; request/response field names `camelCase` in JSON, `snake_case` in DB.
- All timestamps ISO 8601 UTC in API payloads (`startsAt`), plus occurrence payloads include the event `timezone` so clients render local/Jalali correctly. Clients never guess timezone from locale alone.
- IDs are opaque strings (UUID). Slugs used only in public page URLs, not as API identifiers.
- Locale: content endpoints accept the route locale (`/fa/…`, `/en/…` pages; `Accept-Language`/explicit `locale` for API — Phase 1 settles one mechanism and documents it here).

## 2. Response envelope

Success: `{ "data": …, "meta": { … } }`. Error: §4. Lists include `meta.pagination`.

## 3. Pagination, filtering, sorting

- Cursor pagination for feeds (posts, messages, notifications): `?cursor=&limit=` (limit default 20, max 50, Provisional). Offset pagination acceptable for admin tables only.
- Discovery filters: `category`, `city`, `format`, `from`, `to`, `q`, `communityId`, `organizerId` (all validated; unknown params → `400`).
- Sort orders are whitelisted per endpoint; default event discovery sort = upcoming occurrences ascending (then relevance when `q` present).

## 4. Errors

Stable machine-readable codes; human messages localized, never leaking internals or stack traces.

```json
{ "error": { "code": "EVENT_FULL", "message": "This occurrence is fully booked.", "details": null, "requestId": "…" } }
```

| HTTP | Codes (initial set) |
|---|---|
| 400 | `VALIDATION_FAILED` (with per-field `details`), `INVALID_FILTER` |
| 401 | `UNAUTHENTICATED`, `OTP_EXPIRED`, `OTP_INVALID`, `OTP_LOCKED`, `OTP_NOT_FOUND`, `PASSWORD_INVALID` |
| 400 (cont.) | `PASSWORD_NOT_SET` (a password change was attempted on an account without one) |
| 403 | `FORBIDDEN`, `NOT_A_PARTICIPANT`, `CAPABILITY_REQUIRED`, `ACCOUNT_SUSPENDED` |
| 404 | `NOT_FOUND` (also used to avoid resource enumeration where required) |
| 403 (cont.) | `MESSAGE_BLOCKED` (generic delivery failure shown to a blocked sender — must not confirm block status, DOMAIN-MODEL §12), `ORGANIZER_SUSPENDED`, `ACCOUNT_DELETION_PENDING` |
| 409 | `ALREADY_REGISTERED`, `EVENT_FULL`, `INVALID_STATE_TRANSITION`, `CAPACITY_BELOW_REGISTRATIONS`, `REVISION_CONFLICT` (stale `revision` on occurrence/event edit — client must reload), `REGISTRATION_CLOSED` |
| 429 | `RATE_LIMITED`, `OTP_COOLDOWN`, `OTP_LOCKED` (with `Retry-After`) |
| 502/503 | `PROVIDER_UNAVAILABLE` (e.g. SMS send failed — never fake-success), `SERVICE_UNAVAILABLE` (a required capability, e.g. `SESSION_SECRET`, is not configured) |

`requestId` on every response; logged server-side (redacted) for correlation.

## 5. Validation & authorization principles

- Every input validated at the route boundary with a schema (unknown/extra fields rejected or stripped consistently — Phase 1 picks one); domain services re-check invariants (capacity, state transitions) inside transactions.
- **Every** handler: (1) authenticate if required, (2) load resource, (3) authorize against the specific resource (owner/manager/participant/admin), (4) only then mutate. BOLA/IDOR tests are mandatory per endpoint (THREAT-MODEL T-04).
- Mutations requiring confirmation semantics (series cancellation, account deletion) require explicit payload flags and re-authentication where specified.
- Idempotency: registration creation must be safe under client retry (duplicate → `409 ALREADY_REGISTERED` with the existing registration in `details`, not a second row). OTP verify is single-use by design.

## 6. Versioning & compatibility

`/api/v1` from day one; additive changes preferred; breaking changes require a new version and a note in this file. Public page URL policy is in [SEO-AND-PERFORMANCE](SEO-AND-PERFORMANCE.md) §2.

## 7. Representative resource map (names only, Phase 4+ defines payloads)

`/api/v1/auth/otp/request|verify`, `/auth/logout`, `/me`, `/me/profile`, `/me/interests`, `/me/privacy`, `/me/registrations`, `/events`, `/events/:id`, `/events/:id/occurrences`, `/occurrences/:id/registrations`, `/communities`, `/communities/:id/memberships`, `/posts`, `/comments`, `/reactions`, `/conversations`, `/messages`, `/notifications`, `/reports`, `/media/uploads`, `/admin/…`, `/organizer/…`. ICS: `/events/:id/occurrences/:occurrenceId.ics` (authenticated or signed-token policy decided in Phase 6 — D-14).

## 8. Phase 3 as-built — identity, profiles, onboarding

This section describes code that exists. Payloads are the ones the routes accept
and return today; the JSON envelope is §2 and errors are §4.

### 8.1 Transport and identity rules

- The only client identity is the `dorehami_session` cookie. No route reads a
  user id, role or account status from a body, query string or header; a field
  named `userId`/`isPlatformAdmin`/`status` in a body is a `400` (strict schemas).
- Session cookie: `HttpOnly`, `Secure` in production, `SameSite=Lax`, `Path=/`.
- Session lifetimes: idle 30 days (sliding, extended on use), absolute 90 days.
  Both are configurable (`SESSION_IDLE_DAYS`, `SESSION_ABSOLUTE_DAYS`); the row,
  not the cookie age, decides validity.
- All `/api/` responses carry `Cache-Control: no-store`, `X-Content-Type-Options:
  nosniff`, `Referrer-Policy: no-referrer` and `X-Request-Id`; API bodies never
  include tokens, password material, OTP codes or another user's phone.
- Validation details use snake_case field keys (`display_name_taken`,
  `unknown_city`, `unknown_category`, `invalid_phone`); the client resolves the
  human string from i18n.

### 8.2 Endpoints

| Method & path | Auth | Request body | Success |
|---|---|---|---|
| `POST /api/v1/auth/otp/request` | none | `{ phone, locale? }` | `202 { data: { phone, expiresAt, resendAfter, isNewAccount } }` |
| `POST /api/v1/auth/otp/verify` | none | `{ phone, code, locale? }` | `200 { data: { user, session: { expiresAt }, isNewAccount } }` + session cookie |
| `POST /api/v1/auth/password` | none | `{ phone, password }` | `200 { data: { user, session: { expiresAt }, isNewAccount: false } }` + session cookie |
| `GET /api/v1/auth/session` | optional | — | `200 { data: { authenticated: false } }` or `{ authenticated: true, user }` |
| `POST /api/v1/auth/logout` | optional | — | `200 { data: { signedOut: true } }` (row revoked, cookie cleared) |
| `POST /api/v1/auth/logout-all` | optional | — | `200 { data: { signedOut: true } }` (every session, including this one, revoked) |
| `GET /api/v1/me` | required | — | `200 { data: SelfUser }` |
| `PATCH /api/v1/me/profile` | required | `{ displayName?, bio?, city?, locale? }` | `200 { data: SelfUser }` |
| `PATCH /api/v1/me/privacy` | required | `{ profileVisibility?, attendeeListVisibility? }` | `200 { data: SelfUser }` |
| `PUT /api/v1/me/interests` | required | `{ interests: string[] }` (0–10 slugs) | `200 { data: SelfUser }` |
| `POST /api/v1/me/onboarding` | required | `{ displayName, bio?, city?, locale?, interests }` (1–10) | `200 { data: SelfUser }` |
| `POST /api/v1/me/password` | required | `{ password }` (10–200 chars) | `200 { data: SelfUser }` |
| `PATCH /api/v1/me/password` | required | `{ currentPassword, newPassword }` | `200 { data: SelfUser }` |
| `GET /api/v1/me/sessions` | required | — | `200 { data: SessionSummary[] }` (own live sessions only) |
| `DELETE /api/v1/me/sessions/:id` | required | — | `200 { data: { revoked: true } }`, `404` if not the caller's |
| `POST /api/v1/me/account/otp` | required | — | `200 { data: { phone, expiresAt, resendAfter } }` (own number, `account_deletion` purpose) |
| `POST /api/v1/me/account/verify` | required | `{ code }` | `200 { data: { reauthenticated: true } }` + re-auth marker cookie |
| `DELETE /api/v1/me/account` | required | `{ confirmation: 'delete', password? }` | `200 { data: { status: 'deletion_pending', consequences, anonymizeAfterDays: 30 } }` |
| `GET /api/v1/profiles/:id` | required | — | `200 { data: PublicProfile }`, `404` when visibility forbids it |
| `GET /api/v1/catalog` | none | — | `200 { data: { cities, categories } }` (seeded catalog) |

`SelfUser`: `id, phone, displayName, bio, city{id,slug,nameFa,nameEn}|null,
locale, interests[], profileVisibility, attendeeListVisibility, onboarded,
hasPassword, isPlatformAdmin, createdAt`.
`PublicProfile` (`/profiles/:id`): `id, displayName, bio, city{slug,nameFa,nameEn}|
null, interests[], isSelf` — **no phone, locale, password state, admin flag or
session data**, even when the viewer is the owner.

### 8.3 Behaviour that the contract depends on

- **OTP**: 6 digits, 5-minute TTL, 5 attempts, 60-second resend cooldown, one live
  challenge per phone+purpose, single use. A wrong guess increments the attempt
  counter and spends the per-phone verify budget; the lockout therefore survives a
  client that requests a fresh challenge. Verify also refuses a code issued before
  a suspension/deletion. `OTP_INVALID` carries `details.attemptsRemaining`;
  `OTP_LOCKED` and `OTP_COOLDOWN` carry `details.retryAfter` and `Retry-After`.
- **No enumeration**: OTP request answers identically for known and unknown
  numbers; password login answers `PASSWORD_INVALID` for an unknown number, a
  number without a password and a wrong password.
- **Password**: optional, never the only way in; set/change requires a live
  session, revokes every other session, keeps the current one. Login is
  rate-limited per phone+IP.
- **Onboarding** is atomic: name, city and interests are written together with
  `onboarded_at`; an unknown city/category slug or a duplicate display name
  rejects the whole call. Display names are unique case-insensitively
  (`details.fields.displayName = "display_name_taken"`).
- **Privacy**: `public` → any authenticated caller; `participants-only` → only the
  owner until Phase 4 knows event participation; `hidden` → nobody but the owner.
  Non-visible and non-existent ids both answer `404`, so neither confirms an
  account.
- **Account deletion** requires re-authentication: the current password when one
  exists, otherwise a fresh `account_deletion` OTP followed by a marker cookie.
  It sets `deletion_pending`, revokes every session immediately, blocks both login
  paths on the next request and hides the public profile. It is a *request*: the
  row is anonymized later (phone released then, DOMAIN-MODEL §10), so the same
  number cannot register again during the window.
- **Re-auth marker**: cookie `dorehami_delete_reauth`, `HttpOnly`,
  `SameSite=Strict`, `Secure` in production, 10 minutes. Value is
  `base64url("<userId>:<expiresAtMs>").HMAC-SHA256(session secret, "delete:"+payload)`.
  It is bound to one user id, is not a session and is cleared when the deletion is
  accepted.

### 8.4 Development-only endpoint

`GET /api/dev/sms/last?phone=…` returns the mock adapter's last code for a number
so a developer can finish the flow without reading logs (logs must never contain
a code). It answers `404` unless `NODE_ENV=development`, and production cannot
reach the mock provider at all (`SMS_PROVIDER=mock` is rejected at boot).

### 8.5 Deliberately not implemented in Phase 3

Email/phone change, admin user management, account restore UI, the scheduled
anonymization job, organizer capability, events, communities, messaging,
notifications and every `/api/v1` route not listed in §8.2. The interactive
sign-in/onboarding screens are also **not** part of this phase's build; §8 is the
contract they will consume when they land.
