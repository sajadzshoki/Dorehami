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

`/api/v1/auth/otp/request|verify`, `/auth/logout`, `/me`, `/me/profile`, `/me/interests`, `/me/privacy`, `/me/registrations`, `/events`, `/events/:id`, `/events/:id/occurrences`, `/occurrences/:id/registrations`, `/communities`, `/communities/:id/memberships`, `/posts`, `/comments`, `/reactions`, `/conversations`, `/messages`, `/notifications`, `/reports`, `/media/uploads`, `/admin/…`, `/organizer/…`. ICS: the implemented public route is `/events/:slug/calendar.ics` (D-14 closed in Phase 6: published events only, no attendee data).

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
| `POST /api/v1/auth/otp/request` | none | `{ phone, locale? }` | `202 { data: { phone, expiresAt, resendAfter } }` — identical for unknown, existing, suspended and deletion-pending numbers |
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

## 9. Phase 4 as-built — events, discovery, registration

This section describes the event slice that exists today. §8 remains the identity
contract; the transport rules, cookie, envelope (§2) and stable error codes (§4)
are unchanged. Routes below were exercised against PostgreSQL 18.6 through the
built Nitro server and in `tests/integration/events-*.test.ts`.

### 9.1 Endpoints

| Method & path | Auth | Request | Success |
|---|---|---|---|
| `GET /api/v1/events` | none | `q, category[], city[], format[], from, to, timezone, sort=soonest\|popular\|newest, page, pageSize` | `200 { data: { items: EventSummary[], total, page, pageSize, hasMore } }` |
| `GET /api/v1/events/:slug` | optional | — | `200 { data: EventDetail }`; draft/rejected/deleted → `404`; cancelled stays `200` |
| `GET /api/v1/events/:slug/calendar.ics` | none | — | `200 text/calendar` for all upcoming occurrences |
| `GET /api/v1/calendar` | none | `from, to, timezone, category[], city[]` (default: today → +60 days) | `200 { data: { days: [{ date, items: [{ event, occurrence }] }], from, to, timezone } }` |
| `GET /api/v1/organizers/:slug` | none | — | `200 { data: { organizer: { slug, displayName, bio }, events: EventSummary[] } }`; suspended organizer → `404` |
| `POST /api/v1/occurrences/:id/registrations` | required | `{}` | `201 { data: { registrationId, occurrence } }` |
| `GET /api/v1/occurrences/:id/attendees` | organizer | — | `200 { data: AttendanceView }` (privacy-filtered names only) |
| `GET /api/v1/me/registrations` | required | — | `200 { data: { items: RegistrationView[] } }` |
| `DELETE /api/v1/me/registrations/:id` | required | — | `200 { data: { registrationId, status } }`; foreign id → `404` |
| `GET /api/v1/me/organizer` | required | — | `200 { data: { profile: OrganizerProfile \| null } }` |
| `POST /api/v1/me/organizer` | required | `{ displayName?, bio?, slug? }` | `201 { data: { profile } }`; idempotent, 200 on repeat |
| `GET /api/v1/me/organizer/events` | organizer | — | `200 { data: { items: OrganizerEvent[] } }` (drafts included) |
| `POST /api/v1/me/organizer/events` | organizer | `EventCreate` | `201 { data: OrganizerEvent }` |
| `GET /api/v1/me/organizer/events/:id` | organizer (owner) | — | `200 { data: OrganizerEvent }` |
| `PATCH /api/v1/me/organizer/events/:id` | organizer (owner) | `EventUpdate` | `200 { data: OrganizerEvent }` |
| `POST /api/v1/me/organizer/events/:id/publish` | organizer (owner) | `{}` | `200 { data: OrganizerEvent }` → `published` or `pending_review` |
| `POST /api/v1/me/organizer/events/:id/cancel` | organizer (owner) | `{ reason? }` | `200 { data: OrganizerEvent }` |
| `POST /api/v1/me/organizer/events/:id/occurrences` | organizer (owner) | `{ startsAt, endsAt, capacity? }` | `201 { data: OrganizerEvent }` |
| `PATCH /api/v1/me/organizer/events/:id/occurrences/:occurrenceId` | organizer (owner) | `{ startsAt?, endsAt?, capacity?, revision }` | `200 { data: OrganizerEvent }`; stale revision → `409 REVISION_CONFLICT` |
| `POST /api/v1/me/organizer/events/:id/occurrences/:occurrenceId/cancel` | organizer (owner) | `{ reason? }` | `200 { data: OrganizerEvent }` |
| `PUT /api/v1/me/organizer/events/:id/series` | organizer (owner) | `{ rule, durationMinutes? }` | `200 { data: OrganizerEvent }` |
| `POST /api/v1/admin/events/:id/review` | platform admin | `{ decision: approve\|reject, reason? }` | `200 { data: OrganizerEvent }` |
| `GET /api/v1/notifications` | required | `limit?` (default 50, max 100) | `200 { data: { items: Notification[], unreadCount } }` |
| `POST /api/v1/notifications/read` | required | `{ ids? }` (all when omitted) | `200 { data: { updated: n } }` |

`EventSummary`: `id, slug, title, summary, format, city{slug,nameFa,nameEn}|null,
categories[], organizer{slug,displayName}, timezone, contentLocale,
nextOccurrence|null, upcomingOccurrences, publishedAt`.
`EventDetail` adds `description, venueText, occurrences[], status, viewer
{ authenticated, registered, canRegister, reason }`.
`OrganizerEvent` adds `capacityDefault` and `series { rule, anchorAt,
durationMinutes, materializedUntil } | null`.
`RegistrationView`: `id, status, registeredAt, cancelledAt, canCancel, occurrence,
event`.

### 9.2 Query semantics

- `from`/`to` are `YYYY-MM-DD` **local dates in the `timezone` parameter**
  (default `Asia/Tehran`), compared against each occurrence's local date. A
  syntactically valid but impossible date (`2026-02-30`) is a validation error
  (`400`), not an empty result.
- Category, city and format repeat or comma-parse into lists; an unknown category
  returns an empty page rather than silently dropping the filter. `pageSize` is
  capped at 48, `page` at 500.
- Only `published`, non-deleted events with at least one upcoming `scheduled`
  occurrence appear in discovery/calendar; `popular` sorts by confirmed seats,
  `newest` by `published_at`.
- Search is one normalized `ILIKE '%term%'` per whitespace-separated term (AND)
  over `events.search_text`, which is maintained on every create/update. The
  normalizer folds Arabic/Persian yeh and kaf, removes ZWNJ and harakat, unifies
  alef/teh-marbuta forms and converts Persian/Arabic digits to ASCII (ADR-0010).

### 9.3 Response and cache divergences (recorded, not silent)

- Every event payload carries the event's IANA `timezone`; the client renders
  dates in that zone and never in the browser's zone. This field was not in the
  Phase 0 sketch of the contract and is an additive change.
- `GET /events/:slug/calendar.ics` is a public text endpoint outside the JSON
  envelope. It contains `UID:<occurrenceId>@dorehami`, UTC `DTSTART`/`DTEND` and
  no `online_url`; `X-WR-CALNAME` uses the event title.
- Public discovery and calendar responses carry
  `Cache-Control: public, max-age=60(, stale-while-revalidate=300)`. Any request
  with a session cookie is still rendered with viewer fields (`joinUrl`,
  `registeredByViewer`) and is not shared-cached by the application.
- Organizer routes answer `403 FORBIDDEN` before body validation, so a
  non-organizer cannot probe the create/update schema.

### 9.4 Deliberately not implemented in Phase 4

Media upload/cover images (the UI uses the curated local photography; ADR-0011
remains open), community↔event linking (Phase 5; `events` has no `community_id`
column yet), organizer profile editing/avatar, admin review **queue UI**, the
scheduled occurrence top-up job, push notifications, and payment/pricing. Events
are free in MVP (A-1). The public `/communities` and `/about` pages still render
Phase 2 presentation content and are not API-backed until Phase 5.

## 10. Phase 5 as-built — communities, social, messaging and media

All routes are under `/api/v1`, use the §2 envelope and the §4 error shape, and
authenticate with the session cookie. `404` is used where confirming existence
would leak a private row; `403` is reserved for a known resource the caller may not
act on. Pagination is `page`/`pageSize` (1–100, default 20) with `total` and
`hasMore`.

### 10.1 Communities

| Method & path | Auth | Semantics |
|---|---|---|
| `GET /communities` | public | Published only. Filters `q` (normalized search text), `city`, `category`, `sort=active\|popular\|newest`; `pageSize` max 48. Returns `CommunitySummary[]`. |
| `POST /communities` | auth | Creates a draft + founder manager in one transaction. Body: name, description, city, categorySlugs (1–3), joinPolicy. `409 COMMUNITY_SLUG_TAKEN` is not exposed: the slug is derived server-side. |
| `GET /communities/by-slug/:slug` | public | Published detail `CommunityDetail`. Managers additionally receive their membership and draft/pending state; other callers get `404` for an unpublished slug. |
| `GET /communities/by-slug/:slug/events` | public | Upcoming published events linked to the community, ordered by next occurrence. |
| `PATCH /communities/:id` | manager | Name/description/city/categories/joinPolicy. Archived → `409`. |
| `POST /communities/:id/publish` | manager | `draft`/`rejected` → `published` for an established organizer, otherwise `pending_review`. |
| `POST /communities/:id/join` | auth | Active membership for `open`, `pending` for `approval`; repeat → `409 ALREADY_MEMBER`. |
| `POST /communities/:id/leave` | active member | `left`, or `409 sole_manager_must_appoint_successor` (see DOMAIN-MODEL §14.1). A sole manager with no other active member archives the community. |
| `GET /communities/:id/members` | active member/manager | Display name, role, status, joinedAt. Never phone or locale. Pending rows are manager-only. |
| `POST /communities/:id/members/decide` | manager | `{ userId, decision: approve\|reject }` on a pending row; `404` if not pending. |
| `POST /communities/:id/members/:userId/manager` | manager | Appoints an active member; `POST .../manager/delete` demotes, `409 last_manager` for the last one. |
| `POST /communities/:id/transfer` | manager | `{ userId }` target must be an active member; the actor becomes a member. |
| `DELETE /communities/:id` | manager | Archives and clears event links atomically; idempotent? No — archived answers `409`. |

### 10.2 Posts, comments and reactions

| Method & path | Auth | Semantics |
|---|---|---|
| `GET /communities/:id/posts` | public on published | `published` only for outsiders; managers also receive `hidden`/`removed`. Cursor-free page pagination, newest first. |
| `POST /communities/:id/posts` | active member | Body 1–5000; `403 membership_required` otherwise; blocked pair → `403 interaction_blocked`. |
| `GET /posts/:id` | public/manager | Post + its comments (one nesting level) + reaction count and `reactedByMe` when signed in. Hidden/removed → `404` to non-managers. |
| `PATCH /posts/:id`, `DELETE /posts/:id` | author | Edit/soft-delete own post; `404` for a foreign id. |
| `POST /posts/:id/moderate` | community manager | `{ action: hide\|remove\|restore, reason? }`. |
| `POST /posts/:id/comments` | active member | Creates a top-level comment. |
| `POST /posts/:id/reactions` | active member | Toggles a like; returns `{ reacted: boolean, count }`. |
| `PATCH /comments/:id`, `DELETE /comments/:id` | author | Same author rules as posts. |
| `POST /comments/:id/reactions` | active member | Toggle a like. |
| `POST /comments/:id/moderate` | manager | `hide\|remove\|restore`. |

### 10.3 Messaging, blocking and reports

| Method & path | Auth | Semantics |
|---|---|---|
| `POST /conversations` | auth | `{ userId }`, requires shared context (`403 shared_context_required`) and no block (`403 interaction_blocked`). Existing pair returns the same conversation id with `created: false` (the route answers `201` for both create and reuse, so clients must read the body). |
| `GET /conversations` | auth | Own conversations, newest activity first, with peer display name and last message preview (no phone). |
| `GET /conversations/:id` | participant | Messages oldest-first + peer summary; non-participant → `404`. Reading marks incoming messages read. |
| `POST /conversations/:id/messages` | participant | Body 1–2000; block → `403 interaction_blocked`; rate limit `message:send` (60/min). Notification payload carries the conversation id only. |
| `GET /blocks` | auth | Own block list (display names only). |
| `POST /blocks` | auth | `{ userId }`; idempotent; cannot block self (`400`). Removes nothing from existing conversations. |
| `DELETE /blocks/:userId` | auth | Idempotent unblock. |
| `POST /reports` | auth | `{ targetType, targetId, reason, details? }`; target must be visible to the reporter (`404` otherwise); duplicate open report → `200` with the existing id. Rate limit 10/day. |

### 10.4 Admin

| Method & path | Auth | Semantics |
|---|---|---|
| `GET /admin/reports` | admin | Queue filter `status`, newest first; reporter identity is reduced to display name. |
| `POST /admin/reports/:id/resolve` | admin | `{ status: under_review\|resolved_action_taken\|resolved_no_action, note? }`; audited. Does not itself hide content. |
| `POST /admin/communities/:id/review` | admin | `{ decision: approve\|reject, reason? }` for `pending_review`; rejection requires a reason. |
| `POST /admin/content/:type/:id/moderate` | admin | `type` is `post\|comment`; `hide\|remove\|restore`; audited with the target type and id, not the body. |

### 10.5 Media

| Method & path | Auth | Semantics |
|---|---|---|
| `POST /media` | auth | Multipart `file` + `purpose=community_cover\|event_cover`; JPEG/PNG/WebP sniffed from bytes, ≤5 MB, SVG rejected. Cover purposes require the matching manager/organizer role. Returns `{ id, url, width, height }`; `url` is a short-lived signed path. |
| `GET /media/:id` | auth (owner or attachable role) | Metadata row, never the bytes. |
| `GET /media/:id/content` | public if attached to published content | Re-checks community/event visibility then streams bytes with `Cache-Control: private, max-age=300`; otherwise `404`. |
| `DELETE /media/:id` | uploader | Soft-deletes the row and removes the object. |

**Divergences recorded, not silent.** (1) `content_reports` is one polymorphic
`targetType`/`targetId` pair (ERD §5). (2) There is no public derivative bucket:
published covers are served through `/media/:id/content`, so the SEO crawler path
is app-mediated rather than a public object URL. (3) No endpoint uploads
attachments to posts or messages in this phase. (4) The event link is organizer-only
via `PUT /me/organizer/events/:id/community` with `{ communityId: string|null }`;
a community manager has no write path to the event.


## 11. Phase 6 as-built — notifications, preferences and Web Push

### 11.1 Endpoints

| Method & path | Auth | Request | Success |
|---|---|---|---|
| `GET /api/v1/notifications` | required | `limit?` (1–100, default 50) | `200 { data: { items, unreadCount } }`; newest first; `cache-control: private, no-store` |
| `GET /api/v1/notifications/unread-count` | required | — | `200 { data: { unreadCount } }` |
| `POST /api/v1/notifications/read` | required | `{ ids?: uuid[] }` (max 100; all when omitted) | `200 { data: { updated: n } }`; idempotent and account-scoped |
| `GET /api/v1/me/notification-preferences` | required | — | `200 { data: { preferences: [{ type, push }] } }`; all 18 known types, defaults applied |
| `PUT /api/v1/me/notification-preferences` | required | `{ preferences: [{ type, push }] }` (1–18, unique types) | `200 { data: { preferences } }`; strict schema, unknown type → `400 VALIDATION_FAILED` |
| `GET /api/v1/push/config` | none | — | `200 { data: { enabled, publicKey } }`; `publicKey` is `null` when VAPID is absent; publicly cacheable 5 min |
| `GET /api/v1/push/subscriptions` | required | — | `200 { data: { items: [{ endpoint, status, createdAt, lastSuccessAt }] } }`; **never returns `p256dh`/`auth`**; no-store |
| `POST /api/v1/push/subscriptions` | required | `{ endpoint: https URL, keys: { p256dh, auth } }` | `201` created / `200` refreshed; same endpoint for another account → `409 INVALID_STATE_TRANSITION { reason: endpoint_taken }`; push disabled → `503 SERVICE_UNAVAILABLE { reason: push_not_configured }`; rate limit 30/h |
| `DELETE /api/v1/push/subscriptions?endpoint=…` | required | query `endpoint` | `200 { data: { revoked: n } }`; pending deliveries for it become `exhausted` |

`Notification`: `id, type, payload|null, linkPath|null, readAt|null, createdAt`.
`payload` is minimal by policy: ids, enums, timestamps, event title, and changed
field values the recipient already had access to. It never contains message
bodies, attendee identities, phone/e-mail or a join URL.

### 11.2 Push delivery semantics

- Enqueue happens in the same transaction as the in-app notification. If VAPID is
  not configured, only the in-app row is written; nothing pretends push exists.
- The worker is in-process (`server/plugins/push-dispatch.ts`), starts only when
  push is enabled, and calls `processPushQueue()` on
  `PUSH_DISPATCH_INTERVAL_SECONDS` (default 30). `PUSH_MAX_ATTEMPTS` (default 3)
  bounds retries; delays are 60 s then 300 s, and a provider `Retry-After` can only
  lengthen them.
- `sent` requires a provider HTTP 2xx. `last_status`/`last_error` record the
  confirmed status or a short code. A browser push service accepting a message is
  **not** proof that a person saw it — API/docs never claim otherwise.
- 404/410 revoke the subscription and exhaust other pending rows for it. A revoked
  subscription is not selected again.
- Reading a notification is independent of push; muting a type does not hide the
  in-app record.

### 11.3 ICS and reminder policy (D-14 closed)

`GET /api/v1/events/:slug/calendar.ics` is public for published events, uses UTC
stamps and a stable UID per occurrence, and contains **no attendee data and no join
URL**. Each `VEVENT` carries `BEGIN:VALARM / TRIGGER:-PT60M / ACTION:DISPLAY` plus
`X-DOREHAMI-REMINDER:PT60M`; calendar clients own the reminder. Dorehami sends no
separate reminder push. Authenticated/signed-token per-user feeds were **not**
implemented; the public event feed is the D-14 decision.


## 12. Phase 7 as-built — organizer workspace and administration

Every route below calls `requireAdmin`/`requireOrganizer` **before** reading its
body or target row, is account- or resource-scoped, and writes exactly one audit
row per successful mutation. An anonymous caller gets `401 UNAUTHENTICATED`; a
signed-in non-admin gets `403 FORBIDDEN`. The Phase 5 report/content routes
(§10.4) keep the same rule and are reused by the admin UI.

### 12.1 Organizer workspace

| Method & path | Auth | Request | Success |
|---|---|---|---|
| `GET /api/v1/me/organizer` | required | — | `200 { data: { profile: OrganizerProfile|null, counts: { events, communities, upcomingRegistrations } } }`; `private, no-store` |
| `PATCH /api/v1/me/organizer` | organizer | `{ displayName?, bio? }` strict | `200 { data: { profile } }`; owner only; audited `organizer.profile_updated` with changed field names only |
| `POST /api/v1/me/organizer/verification` | organizer | `{}` | `200 { data: { profile } }`; idempotent when already `pending`/`verified`; audited `organizer.verification_requested` |
| `GET /api/v1/me/organizer/communities` | organizer | — | `200 { data: { items: ManagedCommunityView[] } }`; only active `manager` memberships |
| `GET /api/v1/me/organizer/events/:id/registrations` | owner organizer | — | `200 { data: OrganizerRegistrationOverview }`; `403` for any other organizer; display names only when `user_profiles.attendee_list_visibility != 'hidden'`; never phones or user ids |

`OrganizerProfile` now carries `verificationRequestedAt` and `suspended`.
`verificationNote` is **admin-only** and is not returned on this route.
`OrganizerRegistrationOverview` carries event status, aggregate/future statistics,
and per-occurrence `capacity, registeredCount, cancelledCount, hiddenCount,
namesVisible, attendees[{ displayName|null }]`. There is no bulk export and no
registration mutation path for organizers; attendees manage their own rows.

Publication on the existing organizer routes is now review-aware: a `new`
organizer, a rejected/unverified profile, or `review.events_require_review=true`
moves a submission to `pending_review` instead of `published`. Community
publication honours `review.communities_require_review` in the same way.

### 12.2 Admin workspace

| Method & path | Request | Success |
|---|---|---|
| `GET /api/v1/admin/dashboard` | — | `200 { data: AdminDashboard }`; real counts (`users`, `organizers`, `events`, `communities`, `reports`, `registrations`) plus 10 recent audit rows; no trend/fake series |
| `GET /api/v1/admin/users` | `q?, status?, role?, page?, pageSize?` | `200 { data: { items: AdminUserRow[], total, page, pageSize } }`; masked phone only |
| `GET /api/v1/admin/users/:id` | — | `200 { data: { user } }`; `404` when absent |
| `POST /api/v1/admin/users/:id/suspend` | `{ reason, confirm:true }` | `200 { data: { cancelledRegistrations, revokedSessions } }`; audited once |
| `POST /api/v1/admin/users/:id/restore` | `{ confirm:true }` | `200 { data: { restored:true } }`; audited once |
| `GET /api/v1/admin/organizers` | `status?, q?, page?, pageSize?` | `200` paged `AdminOrganizerRow[]`, including the admin-only review note |
| `POST /api/v1/admin/organizers/:id/verification` | `{ decision: verify\|reject, note? }` | `200 { data: { profile } }`; only `pending`/`unverified` are decidable |
| `POST /api/v1/admin/organizers/:id/trust` | `{ trustLevel: new\|established }` | `200 { data: { trustLevel } }`; audited `organizer.trust_changed` |
| `POST /api/v1/admin/organizers/:id/suspend` | `{ reason, confirm:true }` | `200 { data: { suspended:true } }`; capability only, existing events stay published |
| `POST /api/v1/admin/organizers/:id/restore` | `{ confirm:true }` | `200 { data: { restored:true } }` |
| `GET /api/v1/admin/events` | `status?, q?, page?, pageSize?` | `200` paged `AdminEventRow[]` |
| `POST /api/v1/admin/events/:id/unpublish` | `{ reason?, confirm:true }` | `200 { data: { event } }`; removes from discovery, keeps registrations, notifies organizer |
| `POST /api/v1/admin/events/:id/cancel` | `{ reason?, confirm:true }` | `200 { data: { event, cancelledOccurrences, notifiedUsers } }`; cancels future sessions and notifies registrants |
| `GET /api/v1/admin/communities` | `status?, page?, pageSize?` | `200` paged `AdminCommunityRow[]` |
| `POST /api/v1/admin/communities/:id/status` | `{ action: suspend\|restore, reason?, confirm:true }` | `200 { data: { community } }` |
| `GET /api/v1/admin/audit-logs` | `actorUserId?, action?, targetType?, from?, to?, page?, pageSize?` | `200` paged `AdminAuditRow[]`; no IP hash, tokens, OTP or free text |
| `GET /api/v1/admin/settings` | — | `200 { data: { settings: AdminSettingRow[] } }`; registry defaults included |
| `PATCH /api/v1/admin/settings` | `{ key, value: boolean }` strict | `200 { data: { setting } }`; unknown key/type `400`; audited by key and values |
| `GET /api/v1/admin/taxonomy` | — | `200 { data: { categories, cities } }` with usage counts |
| `POST /api/v1/admin/categories` | `{ slug, nameFa, nameEn, isActive?, sortOrder? }` | `201 { data: { category } }` |
| `PATCH /api/v1/admin/categories/:id` | `{ nameFa?, nameEn?, isActive?, sortOrder? }` | `200 { data: { category } }` |
| `POST /api/v1/admin/cities` | category fields + `province?` | `201 { data: { city } }` |
| `PATCH /api/v1/admin/cities/:id` | `{ nameFa?, nameEn?, province?, isActive?, sortOrder? }` | `200 { data: { city } }` |

Taxonomy rows are **deactivated, never deleted**, because events and communities
reference them. Admin routes cannot edit event content, register on someone's
behalf, read direct-message bodies, or bulk-export attendees.

### 12.3 Audit actions added in Phase 7

`organizer.profile_updated`, `organizer.verification_requested`,
`organizer.verified`, `organizer.rejected`, `organizer.trust_changed`,
`organizer.suspended`, `organizer.restored`, `admin.user_suspended`,
`admin.user_restored`, `admin.event_unpublished`, `admin.event_cancelled`,
`admin.community_suspended`, `admin.community_restored`,
`admin.category_created`, `admin.category_updated`, `admin.city_created`,
`admin.city_updated`, `admin.setting_updated`.

`audit_logs.metadata` is restricted to booleans, enums, counts, ids and setting
keys: examples are `{ hasExplanation }`, `{ status }`, `{ trustLevel }`,
`{ fields: 'displayName,bio' }`, `{ key, previous, next }` and
`{ cancelledRegistrations, revokedLogins }`. The audit writer rejects
secret-shaped keys (`password`, `token`, `authorization`, `cookie`, `otp…`,
`phone…`) and free-text keys (`reason`, `note`, `details`, `body`, `summary`) at
runtime. Human explanations live on the affected row (`users.suspended_reason`,
`organizer_profiles.verification_note`, report resolution note), not in audit
metadata. IP hashes stay operational data and are never returned by the admin feed.

### 12.4 Settings and notification types

The only editable settings are `review.events_require_review` and
`review.communities_require_review`, both booleans defaulting to `false`.
`system_settings` never stores a secret; environment variables remain the only
secret store.

Phase 7 adds three notification types — `organizer.verification_decided`,
`organizer.suspended` and `event.unpublished` — for **18** total. Preference
routes return and accept all 18.
