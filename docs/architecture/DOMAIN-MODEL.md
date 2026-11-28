# Domain Model — Dorehami

Business rules, states, and invariants. Schema-level detail (fields, keys, indexes) is in [ERD.md](ERD.md); both documents must stay consistent. Labels: Confirmed / Provisional as in PRD.

## 1. Identity

- One **User** account; capabilities (organizer, admin) attach to it (ADR-0006). Auth identifiers: phone (unique, E.164 stored, Provisional format `+98…` default — D-09) and optional password.
- **OTP challenge**: one active challenge per phone+purpose; hashed code only; expiry (Provisional 5 min), max attempts (5), resend cooldown (60s), per-phone/IP rate limits. Verification consumes the challenge (single use — no replay).
- **Session**: server-side, opaque token in HttpOnly Secure cookie; rotation on login and privilege change; logout invalidates server-side; idle/absolute lifetimes in SECURITY-BASELINE §3.
- **Profile**: display name, bio, avatar, city preference, interests, privacy settings (`profile_visibility`, `attendee_list_visibility`: public / participants-only / hidden — defaults Provisional: participants-only).

## 2. Organizers

- **Organizer capability** is granted by self-service activation (Provisional). Phase 4 activates with `trust_level=established` and `verification_status=verified`; Phase 7 keeps both dimensions explicit and editable. **Verification** is `unverified → pending → verified | rejected` (the owner requests a review, an admin decides). **Trust** is `new | established` and controls automatic publication. Admins may change either dimension and may suspend the capability without suspending the account.
- New/low-trust, unverified/rejected-profile and review-flagged organizers' events and communities enter **publication review**; established/verified organizers publish directly under the default policy, still subject to admin moderation. `review.events_require_review` and `review.communities_require_review` can force review for everyone. Admins may unpublish/cancel an event, suspend a community, and suspend an organizer capability; each is a separate audited action.

## 3. Events, series, occurrences

- An **Event** is the public, discoverable description. It either is single (one occurrence) or belongs to an **EventSeries** whose recurrence rule generates **Occurrences**. Even single events have exactly one occurrence, so registration logic is uniform.
- Recurrence rule (Provisional): RFC-5545-inspired subset — frequency (daily/weekly/monthly), interval, weekdays, end by date or count, all anchored to the event's timezone with an explicit materialization window (Provisional: generate/refresh occurrences up to 6 months ahead; occurrences are real rows, editable individually once materialized).
- **Cancelling one occurrence never affects the series or other occurrences.** Series cancellation is a separate explicit action that cancels all future (not past) occurrences and notifies registrants. "This and following" edits are post-MVP unless Phase 4 proves them cheap and safe (Provisional).
- Occurrence states: `scheduled → cancelled` (terminal) ; an occurrence in the past is `completed` by time derivation, not a stored mutation (Provisional). Event publication states: `draft → pending_review → published → rejected/unpublished` (admin) ; `published → cancelled` only via occurrence/series cancellation semantics.
- Format: `in_person` (city + venue text; map link via adapter optional), `online` (join details revealed per §J1 policy), `hybrid` (both).

## 4. Registration & capacity (transactional core)

Invariants (Confirmed):

1. A user may hold at most **one active registration per occurrence** (unique constraint + service check; cancelled registrations don't block re-registering).
2. Confirmed registrations for an occurrence **never exceed capacity**, including under concurrency.
3. Registration ≠ attendance; no attendance state exists in MVP.

Mechanics (ADR-0008): single transaction — lock the occurrence row (`SELECT … FOR UPDATE`) or atomic conditional counter update; check state `scheduled`, `registered_count < capacity`, no active duplicate; insert registration and increment counter (or compute count with locking — Phase 4 picks one, must prove with a concurrency test). Registration states: `confirmed → cancelled_by_user | cancelled_by_event`. Capacity edits: increasing is free; decreasing below current confirmed count is **rejected**. Registration closes at occurrence start (Provisional: also organizer-settable close time, D-10).

## 5. Cancellation policies (must be shown to users before registering)

- **Attendee cancellation (Provisional policy, validate D-10):** free, self-service, until occurrence start; frees capacity immediately; no penalty in MVP.
- **Event/occurrence cancellation by organizer:** allowed any time before start; all confirmed registrants are notified in-app (+push if enabled) and registrations become `cancelled_by_event`. Reason optional-but-prompted.

## 6. Communities & content

- **Community**: public in MVP; founder becomes first manager. States: `draft → pending_review → published → suspended( admin )`. Membership roles: `member`, `manager`. Join: instant, or approval-required if founder enables it (A-3, Provisional). Leaving: immediate; sole manager must appoint a successor or archive the community first (D-13).
- **Event ↔ community:** an event links to at most one community (A-4); linking requires the organizer to be a manager of that community (Provisional).
- **Post/Comment/Reaction:** posts by members; comments on posts (one level nesting, Provisional); reactions are (user, target, type) unique. States: `published → hidden (moderation) → removed`. Editing keeps no public history in MVP (Provisional).
- **Reports:** any authenticated user may report content/users; states `open → under_review → resolved_action_taken | resolved_no_action`; reporter identity visible to admins only.

## 7. Messaging

Conversation = exactly 2 participants (unique pair). Messages readable **only** by participants — enforced server-side on every read/write. Initiation authorization per USER-FLOWS J5 (shared context only, per D-07; no message-request inbox in the recommendation). No group chat in MVP.

## 8. Notifications

In-app notification per user with `read_at`; the implemented types are
`registration.confirmed|cancelled|new|attendee_cancelled`,
`event.material_change|cancelled`, `occurrence.cancelled`,
`community.join_request|membership_decided|role_changed|approved|rejected`,
`post.comment|reaction`, `message.received`, plus Phase 7's
`organizer.verification_decided|suspended` and `event.unpublished` — **18** types.
Notification content never contains
private message bodies, another attendee's identity, a phone/e-mail or a join URL;
links are internal, validated paths (THREAT-MODEL T-21).

**As built (Phase 6).**
- **In-app is the durable record.** Every trigger writes a notification row even if
  the user has muted push. Reading is per-id or all; the unread count is a cheap
  indexed query and drives the header badge.
- **Push is optional and per type.** A missing `notification_preferences` row means
  on. Disabling a type stops new deliveries *and* skips a delivery already queued
  before the switch was flipped. A browser can have several active subscriptions
  (several devices); one account cannot claim another account's endpoint.
- **Outbox, not inline send.** `notify()` inserts `push_deliveries` rows for active
  subscriptions in the same transaction as the notification. A bounded worker
  (30 s default, `PUSH_DISPATCH_INTERVAL_SECONDS`) claims due rows with
  `FOR UPDATE SKIP LOCKED`, calls the `PushProvider`, and records the outcome.
  `sent` means the push service accepted the message (HTTP 2xx), **not** that a
  human saw it. No code path claims delivery without that confirmation.
- **Failure semantics.** 404/410 permanently revokes the subscription and exhausts
  other pending rows for it. Other failures retry after 60 s then 300 s (bounded by
  `PUSH_MAX_ATTEMPTS`, default 3; a provider `Retry-After` is honoured as a
  minimum). Exhausted rows stay as evidence with a short error code and the
  subscription's `failure_count`. Provider exceptions are caught and treated as
  transient. Rows left in `sending` for more than 10 minutes (a crash between
  claim and result) are reclaimed as `pending`; delivery is at-least-once and the
  notification `tag` makes a duplicate replace the visible one.
- **Privacy.** Payloads carry ids, enums, timestamps, the event title (already
  visible to the recipient) and changed field values the recipient already had
  access to. The service worker's push handler accepts only a same-origin internal
  path, defaults to `/`, and renders text supplied by the server; it never opens a
  URL from a notification payload directly.
- **Reminders.** Dorehami does not send a separate "event starts soon" push.
  Calendar export carries a one-hour `VALARM`; reminder ownership stays with the
  user's calendar app, which works while the site is closed and avoids a second
  opt-in surface. This is a deliberate scope decision, not an unfinished job.

**Deferred.** Notification e-mail, digest batching, per-device names and an
admin push tool are not implemented. Retention is the account lifetime; a retention
sweep (D-06) remains a Phase 8/9 decision.

## 9. Deletion, deactivation, retention

- **Soft delete** for domain content where other users' data depends on it (events with registrations, communities with members, posts with comments): state-flag + `deleted_at`, excluded from public queries, retained for audit/disputes (retention period is founder/legal decision D-06 — no period is asserted here; the 12-month figure from Phase 0 is withdrawn pending that decision).
- **Hard delete** for: expired OTP challenges (immediately/cron), revoked sessions, and personal data on account-deletion request after the retention window.
- **Account deletion consequences (must be shown pre-confirmation):** future registrations cancelled; organizer events/communities must be transferred or are unpublished; public posts/comments anonymized to a deleted-user placeholder (personal data removed); DMs retained for the other participant with the sender anonymized (Provisional — D-06); audit-log entries about the user are retained (append-only) with minimal data.
- **AuditLog is append-only at the application level:** no update/delete endpoints or ORM paths; DB-level restriction recommended in Phase 8 hardening.

## 10. Event-domain edge cases (normative, Phase 0.1)

- **Concurrent registration at capacity:** ADR-0008 governs; the losing requests receive `409 EVENT_FULL`, never a waitlist entry (out of scope) and never an over-capacity confirmation. A client retry of a successful registration returns the existing registration (`409 ALREADY_REGISTERED` + existing resource), not an error that implies failure.
- **Event edits after registrations exist:** title/description/media edits are free. **Material changes** (occurrence start/end, timezone, location/venue, format, online link) follow ADR-0007: allowed only for future occurrences, confirmed registrants are notified with old→new values, and registrations are preserved. Capacity decrease below the confirmed count is rejected (`CAPACITY_BELOW_REGISTRATIONS`); capacity increase takes effect immediately.
- **Reschedule vs cancel:** rescheduling keeps registrations; cancelling voids them (`cancelled_by_event`). Organizers pick explicitly — the API must not expose an edit that silently behaves as cancel+recreate (existing registrations and notification history would be lost).
- **Organizer suspended (capability suspended by admin, or account suspended):** creating/editing events is blocked; future occurrences of their events are **not** auto-cancelled by the system. Admin chooses per case: leave published (with organizer unable to manage — flagged in admin UI), unpublish, or cancel-with-notification. The chosen action is audited. Organizer public page shows a suspended/not-available state without exposing the reason.
- **Organizer account deletion:** per §9 the organizer must first transfer or unpublish/cancel future events; if they do not, deletion execution cancels future occurrences with notification to registrants and anonymizes the organizer page. Past events remain as historical, anonymized records.
- **Community deletion / event ownership:** deleting (archiving) a community never deletes its linked events. Linked events become standalone (`community_id` set null in the same transaction) and their organizer keeps full ownership — community membership/management never conferred event rights (ADR-0006). Members are notified of the archival; posts become read-only archived content per §9 retention, not public after archival.
- **Account deletion & phone reuse:** after anonymization completes, the phone number is released and may register a new account (the anonymized row keeps no phone). During `deletion_pending`, login is blocked and the phone cannot start a new registration. (Legal hold exception: D-06.)
- **Suspended user:** sessions revoked, login blocked with `ACCOUNT_SUSPENDED`, existing future registrations cancelled-with-notification to organizers (counts only), content remains published unless separately moderated. Restoration re-activates login but does **not** restore cancelled registrations.

## 11. Authorization & privacy matrix (normative)

Legend: ✔ allowed · — denied · ◐ scoped/partial. Server enforces every cell (ADR-0006).

| Action | Anonymous | Authenticated non-member | Community member | Community manager | Event organizer (owner) | Platform admin |
|---|---|---|---|---|---|---|
| View public event/community/organizer page | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| Register for occurrence / cancel own registration | — | ✔ (own only) | ✔ (own only) | ✔ (own only) | ✔ (own only; not auto-registered) | — (no on-behalf registration in MVP) |
| View attendee list of an occurrence | counts only | ◐ only if own registration + each attendee's setting permits | ◐ same | ◐ same (no extra rights from community role) | ◐ display names per each attendee's setting; **never phone numbers** | — (no bulk export; case-by-case moderation view, audited) |
| Create/edit/cancel event & occurrences | — | — (needs organizer capability) | — | — (needs organizer capability; community role grants nothing) | ✔ own events only | ◐ moderation: unpublish/cancel with audit |
| Link event to a community | — | — | — | ✔ only if also the event's organizer | ✔ only for communities they manage | — |
| Edit community / approve or remove members / moderate its posts | — | — | — | ✔ that community only | ◐ only if also a manager of it | ◐ suspend/restore, audited |
| Post / comment / react in a community | — | — | ✔ | ✔ | ◐ only as a member/manager | — (moderation via hide/remove, audited) |
| Send DM | — | ◐ only within J5 contexts & not blocked | ◐ same | ◐ same | ◐ same | — |
| Block / unblock a user (if D-05 approved) | — | ✔ own block list | ✔ | ✔ | ✔ | — |
| Manage own profile/privacy/sessions | — | ✔ own only | ✔ | ✔ | ✔ | — |
| Suspend user / verify organizer / resolve reports / edit taxonomies / view audit log | — | — | — | — | — | ✔ audited, confirmed |

**Attendee-list privacy resolution (fixes Phase 0 ambiguity):** attendee identities are **never shown to anonymous visitors** (counts only). The `attendee_list_visibility` setting means: `hidden` = nobody but self; `participants-only` (default) = other confirmed registrants of that occurrence and the organizer; `public` = any *authenticated* user. Organizers additionally always see the confirmed count and display names of `participants-only`/`public` attendees for their own occurrence — required to run the event — but never contact details.

## 12. Direct-message blocking (implemented, D-05 approved)

**Blocking is in MVP and implemented in Phase 5.** A block is directional (`user_blocks`), prevents the blocked party from initiating a new conversation and from sending further messages in an existing conversation (the blocker may still read history), is invisible to the blocked party (their sends fail with `403 FORBIDDEN` and the reason `interaction_blocked`; the UI does not confirm who blocked whom), and can be lifted by the blocker at any time. Reporting remains separate and available regardless of block state. The blocked party sees no block indicator, count change or notification; their content is filtered from the blocker's feed and vice versa. Reporting remains available.

## 13. State transition summary

```mermaid
stateDiagram-v2
  [*] --> draft
  draft --> pending_review: submit (low trust)
  draft --> published: submit (trusted)
  pending_review --> published: admin approve
  pending_review --> draft: admin reject (with reason)
  published --> unpublished: admin action / organizer unpublish
  published --> published: occurrence cancelled (event stays)
```

Every transition is validated server-side; invalid transitions return `409` with a stable error code (API-CONTRACTS §4).

## 13. Phase 4 as-built — event slice

This section records the decisions the code actually makes where §2–§5 left a
Provisional choice. It is normative for the shipped slice.

- **Organizer activation (D-04, provisional policy).** Any active account with a
  verified phone may activate the capability; activation is idempotent, creates a
  unique ASCII page slug, and grants `established`/`verified` immediately. The
  `new` trust level still exists and is honoured: a `new` organizer's event is
  published into `pending_review` and is not publicly visible until an admin
  approves it; `established` publishes directly. Suspension hides the public
  organizer page and makes organizer writes `403 ORGANIZER_SUSPENDED`.
- **Publication machine.** `draft → published` for established organizers;
  `draft → pending_review → published` for new ones; a rejection returns the event
  to `draft` (with a reason, admin-only). Cancelling an event is a separate
  `published → cancelled` action, never a delete. A draft or rejected event is a
  public `404`.
- **Recurrence (ADR-0007).** Supported rule: `frequency` daily/weekly/monthly,
  `interval` 1–12, optional `weekdays` (weekly; at most 7, 0 = Sunday), a
  `count` (≤366) or an `until` local date — not both. Expansion happens in the
  event's wall clock and materializes **183 days** ahead at create/update time.
  Weekly rules anchor to the series' own weekday, so "every 2 weeks on Sat+Sun"
  anchored on Saturday includes the immediately following Sunday.
- **Series edits.** A `PUT /series` replaces the rule and reconciles future
  materialized occurrences: an occurrence is pinned (kept unchanged) when it is
  `individually_edited`, has `registered_count > 0`, or has **any** registration
  row (including cancelled). Unpinned future occurrences not present in the new
  rule are deleted; unpinned ones whose end time changed are updated; new slots
  are inserted. Past occurrences are never touched. This is narrower than
  "unmaterialized/future-unmodified" in ADR-0007 and deliberately safer.
- **No background top-up.** Occurrences are materialized only when the event or
  series is created/updated. There is no scheduler in Phase 4, so a series older
  than 183 days has no rows beyond that horizon until a future job lands. Recorded
  as a Phase 6/7 follow-up, not silently implied.
- **Registration (ADR-0008).** One transaction: `SELECT … FOR UPDATE` on the
  occurrence, state/duplicate/capacity checks, insert, conditional counter
  increment. Registration closes at `starts_at`; there is no organizer-settable
  close time in Phase 4 (the D-10 "Provisional" half is not built). A cancelled
  registration frees the seat immediately and the same user may re-register while
  the session is still scheduled. Capacity may not drop below the confirmed count
  (`CAPACITY_BELOW_REGISTRATIONS`), and per-occurrence capacity edits require the
  revision token (`REVISION_CONFLICT`).
- **Cancellation.** Attendee cancellation is self-service until start and is
  idempotent for `cancelled_by_user`; `cancelled_by_event` cannot be cancelled by
  the attendee. Organizer cancellation of one occurrence marks it `cancelled` and
  flips confirmed registrations to `cancelled_by_event`; each affected registrant
  is notified with the reason. Event-level cancellation does the same for every
  future occurrence and leaves past ones intact.
- **Join-link reveal (D-10).** `online_url` appears in an API payload only for the
  organizer and for viewers holding a confirmed registration for that occurrence.
  It is absent from the ICS export and from every anonymous/public payload.
- **Attendee list (T-06).** Only the organizer can read it. Names are returned
  only when the attendee's `attendee_list_visibility` permits it; phone numbers
  are never selected. A count is always available; identities are not.
- **Free events (A-1).** There is no price field. The UI labels events «رایگان» /
  "Free" because MVP policy makes every event free; this is a policy label, not a
  stored amount.


## 14. Phase 5 as-built — communities, social and messaging

This section records the choices the Phase 5 code makes. It is normative for the
shipped slice and follows §6, §7, §11 and §12.

### 14.1 Community lifecycle and membership

- **Creation.** Any authenticated active account may create a `draft` community.
  The creator becomes its active `manager` in the same transaction. Categories
  must exist in the seeded taxonomy (1–3), the city slug must exist, and the slug
  is stable and unique.
- **Publication.** A draft/rejected community can be submitted by its manager.
  An *established* organizer profile publishes directly; every other account goes
  to `pending_review` and is invisible publicly until a platform admin approves.
  Rejection sets `rejected`; the manager may resubmit.
- **Membership.** `open` joins become `active` immediately; `approval` joins become
  `pending`. Managers approve (`active`) or reject (`rejected`). Leaving is
  `left`; manager removal/archival is `removed`. A removed/rejected user may
  request again. A user who already has an active or pending row gets `409`, not a
  second row.
- **Sole manager (D-13).** A manager may not leave while other active members
  remain unless another active manager exists: the API answers `409
  sole_manager_must_appoint_successor`. A sole manager may leave when no other
  active member remains; that archives the community. Managers may appoint/demote
  managers, but the last manager cannot be demoted. Ownership transfer appoints the
  target manager and demotes the actor in one transaction.
- **Archival (soft deletion).** `DELETE /communities/:id` (manager) sets
  `publication_status = 'archived'` and `deleted_at`, marks active memberships
  `removed`, and clears `events.community_id` **in the same transaction**. Events,
  occurrences and registrations are untouched. The FK also uses `SET NULL`, so a
  future code path cannot invent a cascade. No unarchive endpoint exists.
- **Authorization.** Manager capability is always resolved from the current
  `community_memberships` row. A manager role grants **no** event rights.
  Community managers cannot link another organizer's event; only the event's
  organizer may set/clear `community_id`, and only to a published community.

### 14.2 Posts, comments and reactions

- Public reads on a published community list only `published` posts/comments.
  Managers see `hidden`/`removed` rows in the same feed for moderation; authors
  can still see their own visible content. Removed content is soft-deleted.
- Writes require an **active** membership for that community. Authors may edit and
  remove their own content; a manager may `hide`, `remove` or `restore` any post or
  comment in their community. A platform admin may moderate any post/comment from
  the admin surface.
- Comments allow one nesting level; a reply to a reply is `400`.
- Reactions are likes, one per user per target, toggled by `POST`. Blocked pairs
  cannot react to each other.

### 14.3 Direct messages

- Initiation requires **shared context**: both users have active memberships in
  the same published community, or confirmed registrations for the same published
  event occurrence. Without it the API answers `403 shared_context_required`.
- A conversation is an ordered unique pair. Existing conversations stay readable
  while the pair shares no current context. Only the two participants can read or
  send; a non-participant receives `404`, never `403`, so ids are not an oracle.
- A block in either direction stops new messages in an existing conversation
  (`403 interaction_blocked`) but does not delete history. Message notifications
  carry only the conversation id, never the body. Admins have no read endpoint for
  DMs.
- Reads mark incoming messages `read_at`; the response reflects that read.

### 14.4 Reports and moderation

- A report is accepted only after resolving the target and confirming the reporter
  can see it: published community/post/comment/event, an active user, or a message
  in a conversation the reporter participates in. Hidden/removed content and
  non-participant messages answer `404`.
- Duplicate open/under-review reports by the same reporter for the same target are
  idempotent. Report rows are admin-only; details never appear in public APIs,
  notifications or audit metadata.
- Admins list the queue and resolve to `under_review`,
  `resolved_action_taken` or `resolved_no_action`. Content action is a separate
  call (`admin/content/:type/:id/moderate`) so a resolution cannot silently imply
  a deletion that never happened.
- Report creation, message sending and uploads use the existing PostgreSQL
  fixed-window rate limiter (`report:create` 10/day, `message:send` 60/min,
  `media:upload` 20/hour).

### 14.5 Media

- Uploads are multipart images only: JPEG/PNG/WebP detected from magic bytes, never
  SVG or HTML, ≤5 MB by default. A declared type outside that allow-list is
  rejected even when the bytes are valid.
- Keys are server-generated (`purpose/user/uuid.ext`), the bucket is private, and
  the database row is the source of truth. Community covers need an active manager;
  event covers need the event organizer. Public visibility derives from the
  attached community/event being published, not from a client flag.
- Signed URLs expire in ≤15 minutes (default 900 s). The app's byte proxy re-checks
  authorization on every read, so a shared URL cannot bypass access. The storage
  port has a MinIO adapter (production) and an in-memory adapter (development and
  tests only); production boot rejects the memory adapter.
- There is no orphan sweep or image-derivative pipeline yet; deletion is soft at
  the row and hard at the object.


## 14. Phase 7 as-built — organizer workspace and administration

- **Organizer profile.** The owner may change `display_name` and `bio` only.
  Activation grants `established`/`verified` (Phase 4 provisional policy); an
  owner can request verification after an admin has moved the profile to
  `unverified`/`rejected`. A pending request is idempotent. Review notes are
  admin-only and never returned to the owner or the public.
- **Capability suspension ≠ account suspension.** Suspending an organizer blocks
  organizer writes (`403 ORGANIZER_SUSPENDED`) but leaves the account able to use
  Dorehami and leaves already-published events live. Only an explicit admin
  unpublish/cancel changes those events.
- **Account suspension.** Marks the account `suspended`, revokes every session,
  and cancels the person's **future confirmed** registrations as
  `cancelled_by_event`, decrementing each occurrence count in the same
  transaction. Organizers receive a count-only `registration.attendee_cancelled`
  notice; the suspended person's name/phone never enters the notification. Self
  suspension and suspending another platform admin are refused. Restoration makes
  sign-in possible again but does **not** recreate cancelled registrations.
- **Registration overview.** Owner-only; display names are filtered by each
  attendee's `attendee_list_visibility` (`hidden` becomes a count). Phones, user
  ids, DM bodies and bulk export do not exist on the route. Organizers cannot
  mutate a registration.
- **Admin scope.** Admins review, unpublish, cancel, suspend, restore and resolve
  reports. They cannot edit event content, register on behalf, read DMs, or grant
  themselves a resource they do not manage. Every successful admin mutation
  writes exactly one audit row; taxonomy is deactivated, never deleted.
- **Settings.** Only two documented, non-secret booleans exist:
  `review.events_require_review`, `review.communities_require_review` (default
  false). The `system_settings` table has no secret column; secrets stay in env.
- **Audit content.** The append-only log stores actor, action, target type/id and
  a minimal metadata map (counts, enums, booleans, keys). The writer rejects
  secret-shaped and free-text keys at runtime. The human-readable suspension
  reason and review note live on the affected row. IP hashes are not exposed in
  the admin feed.
- **Notifications.** Three Phase 7 types were added: verification decision,
  organizer capability suspension and event unpublish. Phase 6 totals are updated
  to 18 types in preferences and copy.
