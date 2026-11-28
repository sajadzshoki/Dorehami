# ERD & Data Model — Dorehami

PostgreSQL via Drizzle (ADR-0003/0004). Conventions: `id uuid PK` (or `bigint identity` where Phase 1 benchmarks prefer — decide once, Provisional: UUID v7/uuid), `created_at/updated_at timestamptz` (UTC) on mutable rows, enums as PG enums or check-constrained text (Phase 1 picks one consistently). This document is the schema *design*; no migrations exist in Phase 0.

**Phase 0.1 corrections:** (1) `events.organizer_id` references **`organizer_profiles.user_id`**; (2) reactions/reports/media use explicit nullable FKs with exactly-one-target checks; (3) `user_blocks` added as **Proposed, contingent on founder approval D-05**; (4) occurrences gain `revision` (optimistic concurrency) and `individually_edited` (ADR-0007); (5) single stable ASCII slug per resource (D-08).

## 1. Diagram

```mermaid
erDiagram
  USER ||--|| USER_PROFILE : has
  USER ||--o{ USER_INTEREST : selects
  CATEGORY ||--o{ USER_INTEREST : "referenced by"
  USER ||--o| ORGANIZER_PROFILE : "may have"
  USER ||--o{ SESSION : has
  USER ||--o{ OTP_CHALLENGE : requests
  USER ||--o{ COMMUNITY_MEMBERSHIP : joins
  COMMUNITY ||--o{ COMMUNITY_MEMBERSHIP : has
  COMMUNITY ||--o{ COMMUNITY_POST : contains
  USER ||--o{ COMMUNITY_POST : authors
  COMMUNITY_POST ||--o{ COMMENT : has
  USER ||--o{ COMMENT : authors
  USER ||--o{ REACTION : makes
  COMMUNITY_POST ||--o{ REACTION : "target post (nullable FK)"
  COMMENT ||--o{ REACTION : "target comment (nullable FK)"
  EVENT ||--o| EVENT_SERIES : "recurs via"
  EVENT ||--o{ EVENT_OCCURRENCE : has
  EVENT_SERIES ||--o{ EVENT_OCCURRENCE : "generates"
  EVENT ||--o{ EVENT_CATEGORY : tagged
  CATEGORY ||--o{ EVENT_CATEGORY : tags
  COMMUNITY ||--o{ EVENT : "may host"
  ORGANIZER_PROFILE ||--o{ EVENT : "organizes (organizer_id)"
  CITY ||--o{ EVENT : "located in"
  USER ||--o{ EVENT_REGISTRATION : makes
  EVENT_OCCURRENCE ||--o{ EVENT_REGISTRATION : "registered for"
  USER ||--o{ MEDIA_ASSET : uploads
  EVENT ||--o{ MEDIA_ASSET : "cover/gallery (nullable FK)"
  COMMUNITY ||--o{ MEDIA_ASSET : "images (nullable FK)"
  USER ||--o{ NOTIFICATION : receives
  USER ||--o{ NOTIFICATION_PREFERENCE : configures
  USER ||--o{ PUSH_SUBSCRIPTION : owns
  NOTIFICATION ||--o{ PUSH_DELIVERY : "queues"
  PUSH_SUBSCRIPTION ||--o{ PUSH_DELIVERY : "delivers to"
  USER ||--o{ DIRECT_CONVERSATION : "participant A"
  DIRECT_CONVERSATION ||--o{ DIRECT_MESSAGE : contains
  USER ||--o{ DIRECT_MESSAGE : sends
  USER ||--o{ CONTENT_REPORT : files
  COMMUNITY_POST ||--o{ CONTENT_REPORT : "reported (nullable FK)"
  COMMENT ||--o{ CONTENT_REPORT : "reported (nullable FK)"
  EVENT ||--o{ CONTENT_REPORT : "reported (nullable FK)"
  USER ||--o{ CONTENT_REPORT : "reported user (nullable FK)"
  USER ||--o{ AUDIT_LOG : "acts in"
  USER ||--o{ USER_BLOCK : "blocks (proposed, D-05)"
  USER ||--o{ USER_BLOCK : "is blocked by (proposed)"
  CITY ||--o{ COMMUNITY : "based in (optional)"
  CATEGORY ||--o{ COMMUNITY_CATEGORY : tags
  COMMUNITY ||--o{ COMMUNITY_CATEGORY : tagged
```

> Reaction/report/media targets: explicit nullable FK columns (`post_id`, `comment_id`, …) with a `CHECK` that exactly one target is set — unconstrained polymorphic strings are rejected (Phase 0.1). Media assets follow the same pattern (nullable `event_id`/`community_id`; avatars are referenced from `user_profiles.avatar_media_id`). `event_occurrences.series_id`, when present, must satisfy `series.event_id = occurrence.event_id` (composite FK or trigger — Phase 4 picks and tests it).

## 2. Entity detail

Legend — PD: personal-data class (P0 public-by-design, P1 user-controlled, P2 sensitive/private, P3 secret — never stored in plaintext beyond hashing). Del: soft (S) / hard (H).

### Identity
| Entity | Key fields | Constraints / indexes | States | Del / PD |
|---|---|---|---|---|
| `users` | id, phone (unique, E.164), password_hash (nullable), status, is_platform_admin (see note), last_login_at | unique(phone); index(status) | `active → deactivated → deletion_pending → deleted(anonymized)` | S then anonymize / P2 |
| `user_profiles` | user_id PK/FK, display_name, bio, avatar_media_id, city_id, profile_visibility, attendee_list_visibility, locale_pref | FK city, media | — | S / P1 |
| `user_interests` | user_id, category_id | PK(user_id, category_id) | — | H on removal / P1 |
| `otp_challenges` | id, phone, purpose, code_hash, expires_at, attempts, consumed_at, requester_ip | index(phone, purpose); expiry sweep | `pending → consumed/expired/locked` | H (short retention) / P3 |
| `sessions` | id, user_id, token_hash (unique), expires_at, last_seen_at, user_agent, ip | unique(token_hash); index(user_id) | `active → revoked/expired` | H / P3 |
| `organizer_profiles` | user_id PK/FK, page_slug (unique), display_name, bio, verification_status, trust_level, suspended_at | unique(slug) | verification: `unverified → pending → verified/rejected` | S / P1 |

> Admin: `is_platform_admin` boolean on `users` is the Provisional MVP approach, grantable only via CLI/admin action and fully audit-logged (ADR-0006). If Phase 1 prefers a `platform_roles` table, keep the same semantics.

### Catalog
| Entity | Key fields | Constraints / indexes | Del / PD |
|---|---|---|---|
| `categories` | id, slug (unique per locale note), name_fa, name_en, parent_id, sort_order, is_active | unique(slug); index(parent_id) | S (deactivate) / P0 |
| `cities` | id, slug unique, name_fa, name_en, province/region, is_active | unique(slug) | S / P0 |

### Events
| Entity | Key fields | Constraints / indexes | States | Del / PD |
|---|---|---|---|---|
| `events` | id, organizer_id FK → `organizer_profiles(user_id)`, community_id FK nullable, title, description, format, city_id nullable, venue_text, online_url (protected), capacity_default, publication_status, content_locale, slug (single stable ASCII slug) | index(organizer_id), index(community_id), index(publication_status, created_at); unique(slug) | see DOMAIN-MODEL §3 | S / P0–P1 |
| `event_series` | id, event_id unique FK, recurrence_rule (jsonb, validated), timezone (IANA), series_end_at | — | `active → ended/cancelled` | S / P0 |
| `event_occurrences` | id, event_id FK, series_id FK nullable (must match series.event_id), starts_at, ends_at, capacity, registered_count, status, revision (int), individually_edited (bool) | **unique(event_id, starts_at)**; index(starts_at) where status='scheduled'; index(event_id) | `scheduled → cancelled` | S / P0 |
| `event_categories` | event_id, category_id | PK(event_id, category_id) | — | H / P0 |
| `event_registrations` | id, occurrence_id FK, user_id FK, status, registered_at, cancelled_at | **unique(occurrence_id, user_id) where status='confirmed'** (partial unique index); index(user_id, status) | `confirmed → cancelled_by_user/cancelled_by_event` | S / P1 |

Concurrency: registration runs in one transaction locking the occurrence row (or atomic `UPDATE … WHERE registered_count < capacity`); `registered_count` is a maintained counter reconciled by tests (ADR-0008).

### Communities & social
| Entity | Key fields | Constraints / indexes | States | Del / PD |
|---|---|---|---|---|
| `communities` | id, founder_id, name, description, city_id nullable, join_policy, publication_status, slug unique | index(publication_status); slug unique | DOMAIN-MODEL §6 | S / P0 |
| `community_categories` | community_id, category_id | PK pair | — | H / P0 |
| `community_memberships` | id, community_id, user_id, role, status | **unique(community_id, user_id)**; index(user_id) | `pending → active → left/rejected/removed` | S / P1 |
| `community_posts` | id, community_id, author_id, body, status | index(community_id, created_at desc) | `published → hidden → removed` | S / P1 |
| `comments` | id, post_id, author_id, parent_comment_id nullable, body, status | index(post_id, created_at) | same | S / P1 |
| `reactions` | id, user_id, post_id nullable, comment_id nullable, type | unique(user, target) per target type; check exactly-one-target | — | H / P1 |

### Messaging, notifications, moderation, platform
| Entity | Key fields | Constraints / indexes | Del / PD |
|---|---|---|---|
| `direct_conversations` | id, participant_a_id, participant_b_id (ordered pair), last_message_at | **unique(participant_a_id, participant_b_id)**; both FK users | S / P2 |
| `direct_messages` | id, conversation_id, sender_id, body, read_at | index(conversation_id, created_at) | S / P2 |
| `notifications` | id, user_id, type, payload (jsonb, minimal, no message bodies), read_at, link_path (internal validated) | index(user_id, read_at, created_at desc) | H after read window / P1 |
| `push_subscriptions` | id, user_id, endpoint (unique), keys, revoked_at | unique(endpoint) | H / P2 |
| `notification_preferences` | id, user_id, type, push_enabled | unique(user_id, type) | H with account / P1 |
| `push_deliveries` | id, notification_id, subscription_id, status, attempts, next_attempt_at, last_status, last_error, sent_at | unique(notification_id, subscription_id); index(status, next_attempt_at) | H with notification / P2 |
| `content_reports` | id, reporter_id, target type+ids, reason, details, status, handled_by | index(status, created_at) | S (retention D-06) / P2 |
| `media_assets` | id, uploader_id, bucket, object_key (unique), mime_type, size_bytes, width/height, status, event_id nullable FK, community_id nullable FK (≤1 owner set) | unique(object_key); index(event_id), index(community_id) | S→H after orphan sweep / P1 |
| `user_blocks` **(implemented, D-05)** | id, blocker_id FK, blocked_id FK, created_at | **unique(blocker_id, blocked_id)**; check(blocker_id <> blocked_id); index(blocked_id) | H on unblock / P2 |
| `audit_logs` | id, actor_user_id, action, target_type, target_id, metadata (jsonb, minimal), ip, created_at | index(actor), index(target_type,target_id), index(created_at); **append-only** | never deleted in MVP / P2 |
| `system_settings` | key PK, value jsonb, updated_by | — | Only if genuinely needed (Provisional: feature flags like `push_enabled`, review thresholds). No secrets here — secrets live in env. / P0 |

`SystemSetting` is included provisionally for non-secret operational toggles; if Phase 1 finds env config sufficient, drop it (record the decision in ADR-0004 or a new ADR).

## 3. Global rules

- All timestamps UTC `timestamptz`; display conversion per [I18N-AND-DATE](I18N-AND-DATE.md). Recurrence anchored to event timezone (stored IANA name on series/event).
- Slugs: stable, never recycled; renames keep old slug redirecting (301) for public pages (SEO doc §2).
- No OTP codes, passwords (plaintext), session tokens (plaintext), or secrets in any table beyond hashes, and never in logs.
- Personal data minimization: no birthdate/gender/national-id fields in MVP (not required by any flow).

## 4. Phase 4 as-built — event tables

Migration `0002_events.sql` (Drizzle `db/schema.ts` mirrors it). The design above
is preserved; the deltas are listed here so the diagram is not read as a claim
that every sketched column exists.

| Table | As built |
|---|---|
| `events` | `id, organizer_id → organizer_profiles(user_id) ON DELETE CASCADE, title, description, format, city_id?, venue_text?, online_url?, capacity_default, publication_status, content_locale, slug UNIQUE, timezone, search_text, published_at?, deleted_at?, created_at, updated_at`. **No `community_id`** in Phase 4 (Phase 5 will add it with a composite integrity check). Indexes: organizer, status+published_at, city. Check constraints: format, status, locale, `capacity_default >= 1`. |
| `event_series` | `id, event_id UNIQUE → events CASCADE, rule jsonb, anchor_at, duration_minutes, timezone, materialized_until, timestamps`. Timezone is stored on both series and event; the series value is what expansion uses. |
| `event_occurrences` | `id, event_id → events CASCADE, series_id? → event_series SET NULL, starts_at, ends_at, capacity, registered_count, status, revision, individually_edited, cancellation_reason?, cancelled_at?, timestamps`. `UNIQUE(event_id, starts_at)`; partial index on `starts_at WHERE status='scheduled'`; checks for `starts_at < ends_at`, `capacity >= 1`, `0 <= registered_count <= capacity`. |
| `event_categories` | `(event_id, category_id)` PK, both cascade; index on category. |
| `event_registrations` | `id, occurrence_id → event_occurrences CASCADE, user_id → users CASCADE, status, registered_at, cancelled_at?, timestamps`. Partial unique index `event_registrations_active_unique` on `(occurrence_id, user_id) WHERE status='confirmed'`; index on `(user_id, status)`. |

Phase 5 adds `events.community_id`, `media_assets` and the community/social tables.
Phase 6 adds `notification_preferences`, `push_subscriptions` and
`push_deliveries` (ERD §6). Still absent: `event_series.series_end_at` (the rule's
`until`/`count` covers it), `system_settings` (env config was sufficient; push is
feature-flagged by VAPID presence), and any attendance table (registration is not
attendance). `event_occurrences.series_id`
is a plain FK; the service never assigns an occurrence to a series of another
event, and the insert paths are the only writers. A database-level composite FK
is deferred rather than implied.


## 5. Phase 5 as-built — communities, social, messaging and media

Migration `0003_communities_social.sql` (Drizzle `db/schema.ts` mirrors it). The
Phase 0 sketch is preserved; the deltas below are authoritative.

| Table | As built |
|---|---|
| `communities` | `id, founder_id → users CASCADE, name, description, city_id? → cities SET NULL, join_policy ('open'\|'approval'), publication_status ('draft'\|'pending_review'\|'published'\|'rejected'\|'suspended'\|'archived'), slug UNIQUE, search_text, published_at?, deleted_at?, timestamps`. Checks for status, policy, name 2–80, description 10–2000. |
| `community_categories` | `(community_id, category_id)` PK, both CASCADE. |
| `community_memberships` | `id, community_id CASCADE, user_id CASCADE, role ('member'\|'manager'), status ('pending'\|'active'\|'left'\|'rejected'\|'removed'), joined_at?, timestamps`; `UNIQUE(community_id, user_id)`, index on `(user_id, status)` and `(community_id, status)`. |
| `community_posts` | `id, community_id CASCADE, author_id CASCADE, body, status ('published'\|'hidden'\|'removed'), moderation_reason?, edited_at?, timestamps`. Index `(community_id, status, created_at)`. |
| `comments` | `id, post_id CASCADE, author_id CASCADE, parent_comment_id?, body, status, moderation_reason?, edited_at?, timestamps`. One nesting level is enforced in the service (the self-FK is intentionally absent from the first migration to avoid an ordering dependency; the service rejects a parent whose own parent is set). |
| `reactions` | `id, user_id, post_id?, comment_id?, type ('like')`; CHECK exactly one target; partial unique indexes `(user_id, post_id)` and `(user_id, comment_id)`. |
| `content_reports` | `id, reporter_id, target_type ('community'\|'post'\|'comment'\|'event'\|'user'\|'message'), target_id uuid, reason, details?, status ('open'\|'under_review'\|'resolved_action_taken'\|'resolved_no_action'), handled_by?, handled_at?, resolution_note?, timestamps`; indexes on status and target. |
| `user_blocks` | `id, blocker_id CASCADE, blocked_id CASCADE, created_at`; `UNIQUE(blocker_id, blocked_id)`, CHECK distinct, index on blocked_id. |
| `direct_conversations` | `id, participant_a_id, participant_b_id, last_message_at?, timestamps`; ordered-pair `UNIQUE(a,b)`, CHECK distinct. |
| `direct_messages` | `id, conversation_id CASCADE, sender_id, body, read_at?, created_at`; body 1–2000, index `(conversation_id, created_at)`. |
| `media_assets` | `id, uploader_id, bucket, object_key UNIQUE, mime_type, size_bytes, width?, height?, purpose, status, event_id? SET NULL, community_id? SET NULL, timestamps`; CHECK at most one owner and `size_bytes > 0`; indexes on owner and uploader. |
| `events` | Adds `community_id? → communities(id) ON DELETE SET NULL` plus `events_community_idx`. Archiving a community sets it null in the same transaction; no event or registration row is deleted. |

**Divergence from the sketch:** `content_reports` uses one `target_type` + `target_id`
pair rather than six nullable FKs. The service resolves the target and checks the
reporter can see it before insert; admin reads are scoped by type. This keeps
targets consistent across six tables without a six-way CHECK, and is recorded here
rather than silently changing the ERD. `media_assets` has no public derivative
path in this phase: public covers are served through the app's authorized byte
route with a short browser cache.


## 6. Phase 6 as-built — notifications, preferences and push outbox

Migration `0004_notifications_pwa.sql` (Drizzle `db/schema.ts` mirrors it). The
Phase 0 `notifications` row is unchanged.

| Table | As built |
|---|---|
| `notification_preferences` | `id, user_id → users CASCADE, type text, push_enabled bool default true, created_at, updated_at`. `UNIQUE(user_id, type)`; missing row means push is on. In-app notifications are always written, so there is no in-app switch to accidentally suppress the durable record. |
| `push_subscriptions` | `id, user_id → users CASCADE, endpoint text UNIQUE, p256dh, auth, status ('active'\|'revoked'), failure_count, last_success_at?, last_failure_at?, revoked_at?, timestamps`. Index `(user_id, status)`. An endpoint belongs to one account; keys are capabilities and are never returned by the API. |
| `push_deliveries` | `id, notification_id → notifications CASCADE, subscription_id → push_subscriptions CASCADE, status ('pending'\|'sending'\|'sent'\|'failed'\|'exhausted'), attempts, next_attempt_at, last_attempt_at?, last_status int?, last_error?, sent_at?, timestamps`. `UNIQUE(notification_id, subscription_id)` makes enqueue idempotent; index `(status, next_attempt_at)` drives the worker. `last_error` holds a short code (`gone`, `network`, `http_500`, `revoked`, `preference_disabled`), never a provider body. |

The outbox row is inserted in the same transaction as its in-app notification. A
provider call happens later, so a slow/down push service cannot fail a
registration or event update. Delivery is at-least-once (crash between send and
mark), with the same notification `tag` replacing the visible duplicate.

`system_settings` remains intentionally absent: push is enabled by complete VAPID
configuration, and there is no operator toggle that needs a database row yet.

## 7. Phase 7 as-built — organizer review and administration

Migration `0005_organizer_admin.sql` (Drizzle `db/schema.ts` mirrors it). It is
additive: no Phase 4–6 table is renamed or dropped.

| Table | As built |
|---|---|
| `organizer_profiles` (extended) | Adds `verification_requested_at?`, `verification_reviewed_at?`, `verification_reviewed_by? → users SET NULL`, `verification_note?`, `suspended_at?`, `suspended_reason?`, `updated_at`. Checks keep `verification_status` and `trust_level` within their enums; a partial index `(verification_status, verification_requested_at)` serves the review queue. All original columns and the `user_id` PK/FK are unchanged. |
| `system_settings` (new) | `key text PK, value jsonb NOT NULL, updated_by uuid? → users SET NULL, created_at, updated_at`. The service registry is the allow-list; there is **no secret column**. Only `review.events_require_review` and `review.communities_require_review` are editable, both boolean, default `false`. Every update is audited by key/value. |

`organizer_profiles` is still keyed by `user_id`, so `events.organizer_id` keeps
its Phase 4 reference. The new suspension columns describe capability
suspension, not account suspension; `users.status/suspended_at/suspended_reason`
remain the account-level truth. Audit metadata needs no new table: the existing
append-only `audit_logs` row carries only minimal metadata, enforced by the
service-layer deny-list.
